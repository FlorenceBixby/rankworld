import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { execFile } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'

// Runs the smoke test's own shell steps from ci.yml against a local server.
const workflow = readFileSync(path.resolve(__dirname, '../../.github/workflows/ci.yml'), 'utf8')
const smoke = workflow.slice(workflow.indexOf('\n  smoke-test:'), workflow.indexOf('\n  deploy-prod:'))
const steps = new Map(smoke.split(/\n {6}- name: /).slice(1).map(s => {
  const script = s.slice(s.indexOf('run: |\n') + 7).split('\n').filter(l => !l.trim() || l.startsWith(' '.repeat(10)))
  return [s.slice(0, s.indexOf('\n')), script.map(l => l.slice(10)).join('\n')]
}))

const CHECKS: [name: string, path: string][] = [
  ['Check landing page contains expected content', '/'],
  ['Check /create page loads', '/create'],
  ['Check brackets API responds', '/api/brackets'],
  ['Check security headers present', '/'],
  ['Check preview is noindex', '/'],
]

let server: Server
let dir: string
let requests: string[] = []
type Trouble = '404' | 'stall' | 'cut'
let notReady = 0 // how many requests go wrong first
let trouble: Trouble = '404'

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'rw-smoke-steps-'))
  // Record the pauses instead of waiting, and give up sooner on answers that stall.
  writeFileSync(path.join(dir, 'env.sh'), `
sleep() { echo "PAUSE $1"; }
curl() {
  local args=() a
  for a in "$@"; do if [ "$a" = 15 ]; then a=$TIME_LIMIT; fi; args+=("$a"); done
  command curl "\${args[@]}"
}
`)
  server = createServer((req, res) => {
    requests.push(req.url!)
    if (requests.length <= notReady) {
      if (trouble === '404') { res.writeHead(404).end('Not found'); return }
      // A 200 with everything the checks look for, but the answer never finishes. A HEAD answer is
      // only headers, so there the last header is left open.
      req.socket.write('HTTP/1.1 200 OK\r\nX-Frame-Options: DENY\r\nX-Content-Type-Options: nosniff\r\nX-Robots-Tag: noindex\r\nContent-Length: 9999\r\n'
        + (req.method === 'HEAD' ? 'X-More: ' : '\r\nRank anything on rankworld'))
      if (trouble === 'cut') setTimeout(() => req.method === 'HEAD' ? req.socket.resetAndDestroy() : req.socket.destroy(), 20)
      return
    }
    res.writeHead(200, { 'X-Frame-Options': 'DENY', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex' })
      .end('Rank anything on rankworld')
  })
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r))
})
afterAll(async () => {
  server.closeAllConnections()
  await new Promise(r => server.close(r))
  rmSync(dir, { recursive: true, force: true })
})

function run(name: string, not_ready: number, how: Trouble = '404', url?: string) {
  requests = []
  notReady = not_ready
  trouble = how
  const file = path.join(dir, 'step.sh')
  writeFileSync(file, steps.get(name)!)
  const PREVIEW_URL = url ?? `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  // GitHub runs these steps with `bash -e`.
  return new Promise<{ code: number; out: string; pauses: string[] }>(resolve =>
    execFile('bash', ['-e', file], { env: { ...process.env, PREVIEW_URL, BASH_ENV: path.join(dir, 'env.sh'), TIME_LIMIT: how !== 'stall' ? '15' : not_ready > 1 ? '0.3' : '1' } }, (err, out) =>
      resolve({ code: err ? Number(err.code) : 0, out, pauses: out.match(/PAUSE \d+/g) ?? [] })))
}

describe('smoke test steps in ci.yml', () => {
  it('covers every step after the wait for the SHA', () => {
    expect([...steps.keys()].slice(2)).toEqual(CHECKS.map(c => c[0]))
  })

  describe.each(CHECKS)('%s', (name, route) => {
    it('passes at once when the route is ready', async () => {
      const r = await run(name, 0)
      expect(r.code).toBe(0)
      expect(requests).toEqual([route])
      expect(r.pauses).toEqual([])
    })
    it('passes when the route answers 404 at first, then works', async () => {
      const r = await run(name, 6)
      expect(r.code).toBe(0)
      expect(requests).toHaveLength(7)
      expect(r.pauses).toEqual(Array(6).fill('PAUSE 10'))
    })
    it('fails when the route stays down, after 7 tries', async () => {
      const r = await run(name, Infinity)
      expect(r.code).toBe(1)
      expect(r.out).toContain('ERROR: ')
      expect(requests).toHaveLength(7)
      expect(r.pauses).toHaveLength(6)
    })
    it.each(['stall', 'cut'] as const)('fails when every answer starts with a 200 and then goes wrong (%s)', async how => {
      const r = await run(name, Infinity, how)
      expect(r.code).toBe(1)
      expect(r.out).toMatch(/ERROR: request failed \(curl error \d+\)/)
      expect(requests).toHaveLength(7)
    }, 20_000)
    it.each(['stall', 'cut'] as const)('passes when only the first answer goes wrong (%s)', async how => {
      const r = await run(name, 1, how)
      expect(r.code).toBe(0)
      expect(requests).toHaveLength(2)
    })
    it('fails when nothing answers at all', async () => {
      const r = await run(name, 0, '404', 'http://127.0.0.1:1')
      expect(r.code).toBe(1)
      expect(r.pauses).toHaveLength(6)
    })
  })
})
