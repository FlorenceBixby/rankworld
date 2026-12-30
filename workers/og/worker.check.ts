import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Miniflare, Response } from 'miniflare'
import { createBracket } from '../../src/lib/bracket'

// The Worker as it is released, in Cloudflare's own runtime. A request that is cut off stops there and
// then; nothing it left behind may keep the next ones waiting.
const here = import.meta.dirname, root = join(here, '../..')
const file = (p: string) => readFileSync(join(here, 'assets', p))
const PLAIN = file('og.png').length
const V = '0'.repeat(14)
let bundle = '', options: Record<string, unknown>
let mf: Miniflare | undefined
// Stands where Cloudflare's network does. With ?cut it leaves before the answer, and that cancels the
// Worker's request; a socket closed on this computer isn't always noticed.
const FRONT = `export default { async fetch(req, env) {
  const url = new URL(req.url), cut = url.searchParams.get('cut')
  url.search = ''
  const answer = env.OG.fetch(url)
  if (cut === null) return answer
  answer.catch(() => {})
  await scheduler.wait(Number(cut))
  return new Response('')
} }`
/** Every file the Worker asked for, and a hold on them for as long as the test wants. */
let asked: string[] = [], hold: Promise<void> | undefined

beforeAll(() => {
  bundle = mkdtempSync(join(tmpdir(), 'og-bundle-'))
  execFileSync('npx', ['wrangler', 'deploy', '--dry-run', '--config', join(here, 'wrangler.toml'), '--outdir', bundle], { cwd: root, env: { ...process.env, CI: 'true', WRANGLER_SEND_METRICS: 'false' } })
  const toml = readFileSync(join(here, 'wrangler.toml'), 'utf8')
  options = {
    name: 'og', modules: true, modulesRoot: bundle, scriptPath: join(bundle, 'index.js'), modulesRules: [{ type: 'CompiledWasm', include: ['**/*.wasm'] }],
    compatibilityDate: /compatibility_date = "(.+)"/.exec(toml)![1], d1Databases: ['DB'],
    serviceBindings: { ASSETS: async (req: { url: string }) => {
      const path = new URL(req.url).pathname
      asked.push(path)
      if (path !== '/og.png') await hold
      return new Response(file(path))
    } },
  }
}, 120_000)
afterEach(async () => { await mf?.dispose(); mf = undefined; asked = []; hold = undefined })

async function start(brackets: number) {
  mf = new Miniflare({ workers: [
    { name: 'front', modules: true, script: FRONT, compatibilityDate: '2024-10-14', serviceBindings: { OG: 'og' } }, options,
  ] } as unknown as ConstructorParameters<typeof Miniflare>[0])
  const db = await mf.getD1Database('DB', 'og')
  for (const f of readdirSync(join(root, 'migrations')).filter(f => /^000[1-3]_/.test(f)).sort()) {
    for (const sql of readFileSync(join(root, 'migrations', f), 'utf8').replace(/--.*$/gm, '').split(';').filter(s => s.trim())) await db.prepare(sql).run()
  }
  const data = JSON.stringify(createBracket('Best Pizza', 'Food', 8, ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight']))
  for (let i = 0; i < brackets; i++) await db.prepare('INSERT INTO brackets VALUES (?,?,?,?,?,?,?,?,?,?)').bind(`id${i}`, 's', 'Best Pizza', 'Food', 8, data, 1, `public000${i}`, 1, 1).run()
  return mf.ready
}
/** Asks for a picture; `cut` ends the request after so many milliseconds. Gives the size of what came. */
async function ask(at: URL, i: number, cut?: number): Promise<number> {
  const url = new URL(`/og/public000${i}/${V}.png${cut === undefined ? '' : `?cut=${cut}`}`, at)
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) })
  return (await res.arrayBuffer()).byteLength
}
const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms))

describe('when the first request is cut off while it loads', () => {
  it('the ones waiting beside it and every later one still get their own picture', async () => {
    const at = await start(3)
    hold = wait(1500)
    const cut = ask(at, 0, 700)
    await wait(300)
    const beside = [ask(at, 0), ask(at, 1)]
    await cut
    for (const size of [...await Promise.all(beside), await ask(at, 0), await ask(at, 1), await ask(at, 2)]) {
      expect(size).toBeGreaterThan(5000)
      expect(size).not.toBe(PLAIN)
    }
  }, 60_000)

  it('also when nobody was waiting', async () => {
    const at = await start(2)
    hold = wait(1200)
    await ask(at, 0, 500)
    await wait(200)
    for (const i of [0, 1, 0]) expect(await ask(at, i)).not.toBe(PLAIN)
  }, 60_000)
})

describe('when loading gets stuck', () => {
  it('gives the plain picture in time, and starts again for the next request', async () => {
    const at = await start(1)
    let free = () => {}
    hold = new Promise(done => { free = done })
    const began = Date.now()
    expect(await ask(at, 0)).toBe(PLAIN)
    expect(Date.now() - began).toBeLessThan(10_000)
    hold = undefined
    expect(await ask(at, 0)).not.toBe(PLAIN)
    free()
  }, 60_000)
})

describe('30 requests at once, before anything is loaded', () => {
  it('load each font once', async () => {
    const at = await start(9)
    hold = wait(300)
    const sizes = await Promise.all(Array.from({ length: 30 }, (_, i) => ask(at, i % 9)))
    expect(sizes.filter(s => s === PLAIN)).toEqual([])
    const fonts = asked.filter(p => p.startsWith('/fonts/'))
    expect(fonts.length).toBe(new Set(fonts).size)
  }, 60_000)
})
