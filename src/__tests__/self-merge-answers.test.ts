import { spawnSync } from 'child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join, resolve } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { RESULT_LINES } from '../../scripts/self-merge.mjs'

// Runs the whole guard against a stand-in `gh`. PATH holds only the stand-in, so the real one can't
// be reached. The stand-in answers reads from files, and writes down and fails every write.

const MB = 1024 * 1024
const REPO = 'example/repo'
const SHA = 'a'.repeat(40)
const MERGE = `PUT /repos/${REPO}/pulls/7/merge`

const FAKE_GH = `#!${process.execPath}
const { appendFileSync, existsSync, readFileSync } = require('fs')
const { join } = require('path')
const args = process.argv.slice(2)
if (args.length !== 2 || args[0] !== 'api') {
  appendFileSync(join(__dirname, 'writes'), args[2] + ' ' + args[3] + '\\n')
  console.error('stand-in gh: no writes')
  process.exit(1)
}
const file = join(__dirname, 'answers', encodeURIComponent(args[1]))
if (!existsSync(file)) { console.error('stand-in gh: no answer for ' + args[1]); process.exit(1) }
process.stdout.write(readFileSync(file))
if (existsSync(file + '.fails')) process.exitCode = 1
`

let dir: string

const file_for = (path: string) => join(dir, 'answers', encodeURIComponent(`/repos/${REPO}/${path}`))
const answer = (path: string, body: unknown) =>
  writeFileSync(file_for(path), typeof body === 'string' ? body : JSON.stringify(body))
const closed_page = (page: number) => `pulls?state=closed&per_page=100&page=${page}&sort=updated&direction=desc`

const minutes_ago = (n: number) => new Date(Date.now() - n * 60_000).toISOString()

/** Closed pull requests from today that don't count as loop merges, with long descriptions. */
const closed_prs = (count: number, body_length = 10) => Array.from({ length: count }, (_, i) => ({
  number: 1000 + i, merged_at: minutes_ago(1), updated_at: minutes_ago(1),
  head: { ref: `other/${i}` }, body: 'x'.repeat(body_length),
}))
const loop_merge = () => ({ ...closed_prs(1)[0], head: { ref: 'loop/just-merged' } })

const CI_RUNS = 'actions/workflows/ci.yml/runs?branch=main&event=push&per_page='

/** Every answer the guard asks for, for a pull request it would merge. */
function good_answers(): Record<string, unknown> {
  const repo = { full_name: REPO }
  const main_run = { id: 5, head_sha: 'b'.repeat(40), status: 'completed', conclusion: 'success' }
  return {
    'pulls/7': {
      state: 'open', draft: false, mergeable: true, changed_files: 1,
      base: { ref: 'main', repo }, head: { ref: 'loop/fix', sha: SHA, repo },
    },
    [`commits/${SHA}/check-runs?per_page=100`]: {
      check_runs: [
        'Type check + tests', 'CodeQL', 'Analyze (javascript-typescript)', 'Analyze (actions)', 'Cloudflare Pages', 'Browser tests',
      ].map(name => ({ name, conclusion: 'success' })),
    },
    [`commits/${SHA}/statuses?per_page=100`]: [{ context: 'independent-review', state: 'success' }],
    'issues?state=open&labels=release-rolled-back&per_page=10': [],
    'issues?state=all&labels=release-rolled-back&per_page=100': [],
    [`${CI_RUNS}1`]: { workflow_runs: [main_run] },
    [`${CI_RUNS}20`]: { workflow_runs: [main_run] },
    'actions/runs/5/jobs?filter=all&per_page=100': { jobs: [] },
    'pulls/7/files?per_page=100&page=1': [{ filename: 'src/lib/bracket.ts', status: 'modified', patch: '+// fix' }],
    [`compare/main...${SHA}`]: { behind_by: 0 },
    [closed_page(1)]: closed_prs(3),
    [closed_page(2)]: [],
  }
}

function run_guard() {
  const r = spawnSync(process.execPath, [resolve('scripts/self-merge.mjs'), '7'], {
    encoding: 'utf8', env: { NODE_ENV: 'test', PATH: dir, GITHUB_REPOSITORY: REPO, TMPDIR: dir },
  })
  const writes = join(dir, 'writes')
  return {
    exit: r.status,
    output: r.stdout + r.stderr,
    result: r.stdout.trim().split('\n').pop(),
    writes: existsSync(writes) ? readFileSync(writes, 'utf8').trim().split('\n') : [],
  }
}

/** It decided to merge and asked for exactly that; the stand-in then failed the request. */
function expect_merge_asked(r: ReturnType<typeof run_guard>) {
  expect(r.output).toContain('All checks passed')
  expect(r.writes).toEqual([MERGE])
  expect(r.result).toBe(RESULT_LINES.failed)
}

function expect_refused(r: ReturnType<typeof run_guard>, reason: string) {
  expect(r.output).toContain(reason)
  expect(r.result).toBe(RESULT_LINES.refused)
  expect(r.exit).toBe(1)
  expect(r.writes).toEqual([])
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'self-merge-answers-'))
  mkdirSync(join(dir, 'answers'))
  writeFileSync(join(dir, 'gh'), FAKE_GH)
  chmodSync(join(dir, 'gh'), 0o755)
  for (const [path, body] of Object.entries(good_answers())) answer(path, body)
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe('self-merge guard — long answers', { timeout: 60_000 }, () => {
  it('asks for the merge when every answer is good', () => {
    expect_merge_asked(run_guard())
  })

  it.each([
    ['just above 1 MB', 56, 20_000, 1],
    ['far above 1 MB', 100, 400_000, 38],
  ])('reads a list of closed pull requests %s', (_label, count, body_length, at_least_mb) => {
    const list = JSON.stringify(closed_prs(count, body_length))
    expect(list.length).toBeGreaterThan(at_least_mb * MB)
    answer(closed_page(1), list)
    expect_merge_asked(run_guard())
  })

  it('still counts a recent loop merge at the end of a long list', () => {
    answer(closed_page(1), [...closed_prs(99, 40_000), loop_merge()])
    expect_refused(run_guard(), 'a loop/ PR was merged')
  })

  it('reads every other answer above 1 MB too', () => {
    for (const [path, body] of Object.entries(good_answers())) answer(path, ' '.repeat(1.1 * MB) + JSON.stringify(body))
    expect_merge_asked(run_guard())
  })
})

describe('self-merge guard — browser tests', { timeout: 60_000 }, () => {
  const runs_on = (sha: string) => `commits/${sha}/check-runs?per_page=100`
  const good = good_answers()[runs_on(SHA)] as { check_runs: { name: string, conclusion: string | null }[] }

  it('doesn’t count a pass on an older commit when the newest has none', () => {
    answer(runs_on('c'.repeat(40)), good)
    answer(runs_on(SHA), { check_runs: good.check_runs.filter(c => c.name !== 'Browser tests') })
    expect_refused(run_guard(), 'required check "Browser tests" is missing')
  })

  it('doesn’t count a pass on an older commit while the newest is still being tested', () => {
    answer(runs_on('c'.repeat(40)), good)
    answer(runs_on(SHA), { check_runs: good.check_runs.map(c => c.name === 'Browser tests' ? { ...c, conclusion: null } : c) })
    expect_refused(run_guard(), 'required check "Browser tests" is null, not success')
  })
})

describe('self-merge guard — wrong answers to the list of closed pull requests', { timeout: 60_000 }, () => {
  const COULD_NOT = 'REFUSE: could not fetch recent PRs'
  const long_list = () => JSON.stringify(closed_prs(56, 20_000))

  it.each([
    ['a long list cut off halfway', () => long_list().slice(0, 600_000)],
    ['a long list without its last character', () => long_list().slice(0, -1)],
    ['a list cut off after a whole entry', () => JSON.stringify(closed_prs(3)).slice(0, -1)],
    ['nothing at all', () => ''],
    ['an empty list', () => '[]'],
    ['null', () => 'null'],
    ['an error message instead of a list', () => '{"message":"Server Error"}'],
    ['a web page', () => '<html><body>502</body></html>'],
  ])('refuses %s', (_label, body) => {
    answer(closed_page(1), body())
    expect_refused(run_guard(), COULD_NOT)
  })

  it('refuses when gh reports an error, even if a whole list came with it', () => {
    writeFileSync(file_for(closed_page(1)) + '.fails', '')
    expect_refused(run_guard(), COULD_NOT)
  })

  it('refuses when the second page is cut off', () => {
    answer(closed_page(2), long_list().slice(0, 600_000))
    expect_refused(run_guard(), COULD_NOT)
  })

  it('looks past a page with fewer than 100 entries', () => {
    answer(closed_page(2), [loop_merge()])
    answer(closed_page(3), [])
    expect_refused(run_guard(), 'a loop/ PR was merged')
  })
})
