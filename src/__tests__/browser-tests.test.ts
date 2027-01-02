import { beforeAll, describe, expect, it } from 'vitest'
import { execFile, spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'

// The browser tests run on GitHub in parts. A test that is in no part would never run there, and nobody would notice.
const root = path.resolve(__dirname, '../..')
const workflow = readFileSync(path.join(root, '.github/workflows/browser-tests.yml'), 'utf8')
const all = (re: RegExp) => [...workflow.matchAll(re)].map(m => m[1])
const command = all(/^ +- run: (npx playwright test .*)$/gm)
const parts = all(/^ {12}tests: (.+)$/gm)

/** The tests a command would run, without running them. */
async function listed(run: string) {
  const { stdout } = await promisify(execFile)('sh', ['-c', `${run} --list --reporter=list`], { cwd: root })
  const tests = stdout.split('\n').filter(l => l.startsWith('  [')).map(l => l.trim())
  expect(stdout).toContain(`Total: ${tests.length} test`)
  return tests
}

describe('browser tests on GitHub', () => {
  let every: string[], each: string[][]
  beforeAll(async () => {
    expect(command).toEqual(['npx playwright test -c e2e ${{ matrix.tests }}'])
    every = await listed('npx playwright test -c e2e')
    each = []
    for (const part of parts) each.push(await listed(command[0].replace('${{ matrix.tests }}', () => part)))
  }, 120_000)

  it('the parts together are all the tests, each once', () => {
    expect(every.length).toBeGreaterThan(0)
    expect(each.flat().sort()).toEqual([...every].sort())
  })

  it('a part installs the browser its tests need', () => {
    const browsers = all(/^ {12}browser: (.+)$/gm)
    expect(browsers).toEqual(each.map(tests => tests.some(t => t.startsWith('[phone, WebKit]')) ? 'webkit' : 'chromium'))
  })

  it('the last job passes only when every part did', () => {
    const last = workflow.slice(workflow.indexOf('\n  all:'))
    expect(last).toContain('\n    name: Browser tests\n    if: always()\n    needs: parts\n')
    expect(last).toContain('RESULT: ${{ needs.parts.result }}')
    const script = last.slice(last.indexOf('run: |\n') + 7, last.indexOf('        env:'))
    const passes = (RESULT: string) => spawnSync('bash', ['-e', '-c', script], { env: { ...process.env, RESULT } }).status === 0
    expect(['success', 'failure', 'cancelled', 'skipped', ''].filter(passes)).toEqual(['success'])
  })
})
