import { afterEach, describe, it, expect, vi } from 'vitest'
import { decide, RESULT_LINES, central_midnight, uncleared_rollbacks } from '../../scripts/self-merge.mjs'

// ── fixtures ──────────────────────────────────────────────────────────────────

function passing_pr(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    state: 'open',
    draft: false,
    base: { ref: 'main', repo: { full_name: 'burkeruder/rankworld' } },
    head: { ref: 'loop/2026-12-16-fix', sha: 'abc123', repo: { full_name: 'burkeruder/rankworld' } },
    mergeable: true,
    mergeable_state: 'clean',
    changed_files: 1,
    ...overrides,
  }
}

function passing_check_runs() {
  return [
    { name: 'Type check + tests', conclusion: 'success' },
    { name: 'CodeQL', conclusion: 'success' },
    { name: 'Analyze (javascript-typescript)', conclusion: 'success' },
    { name: 'Analyze (actions)', conclusion: 'success' },
    { name: 'Cloudflare Pages', conclusion: 'success' },
    { name: 'Browser tests', conclusion: 'success' },
  ]
}

function passing_statuses() {
  return [
    { name: 'independent-review', state: 'success' },
  ]
}

/** @deprecated use passing_check_runs() / passing_statuses() */
function passing_checks() {
  return [...passing_statuses(), ...passing_check_runs()]
}

function passing_main_run() {
  return { status: 'completed', conclusion: 'success' }
}

function no_issues() { return [] }

function no_recent_merges() { return [] }

function clean_diff(files: { filename: string; patch?: string; status?: string; previous_filename?: string }[] = [
  { filename: 'src/lib/bracket.ts', patch: '+// fix' },
]) {
  return { files, truncated: false }
}

function call_decide(overrides: {
  pr?: object;
  check_run_items?: object[];
  status_items?: object[];
  issues?: object[];
  main_run?: object | null;
  merges?: object[];
  diff?: object;
  behind_by?: number;
  main_run_rolled_back?: boolean;
} = {}) {
  return decide(
    overrides.pr ?? passing_pr(),
    overrides.check_run_items ?? passing_check_runs(),
    overrides.status_items ?? passing_statuses(),
    overrides.issues ?? no_issues(),
    overrides.main_run !== undefined ? overrides.main_run : passing_main_run(),
    overrides.merges ?? no_recent_merges(),
    overrides.diff ?? clean_diff(),
    'burkeruder/rankworld',
    overrides.behind_by ?? 0,
    overrides.main_run_rolled_back ?? false,
  )
}

// ── RESULT_LINES (item 8) ─────────────────────────────────────────────────────

describe('RESULT_LINES', () => {
  it('all values are distinct and start with "RESULT:"', () => {
    const vals = Object.values(RESULT_LINES)
    expect(new Set(vals).size).toBe(vals.length)
    for (const v of vals) expect(v).toMatch(/^RESULT: /)
  })

  it('has released, refused, rolled_back, failed, unknown keys', () => {
    expect(RESULT_LINES).toHaveProperty('released')
    expect(RESULT_LINES).toHaveProperty('refused')
    expect(RESULT_LINES).toHaveProperty('rolled_back')
    expect(RESULT_LINES).toHaveProperty('failed')
    expect(RESULT_LINES).toHaveProperty('unknown')
  })
})

// ── central_midnight (item 14) ────────────────────────────────────────────────

describe('central_midnight', () => {
  it('returns midnight in America/Chicago (not UTC)', () => {
    const midnight = central_midnight()
    // Format back as time in Chicago — should show 00:00:00
    const chicago_time = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Chicago',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
      hour12: false,
    }).format(midnight)
    expect(chicago_time).toBe('00:00:00')
  })

  it('is at most 24h in the past from now', () => {
    const midnight = central_midnight()
    const now = Date.now()
    expect(now - midnight.getTime()).toBeGreaterThanOrEqual(0)
    expect(now - midnight.getTime()).toBeLessThan(24 * 60 * 60 * 1000)
  })
})

// ── passing case ──────────────────────────────────────────────────────────────

describe('decide — single passing case', () => {
  it('allows when every condition is met', () => {
    const { allowed, reasons } = call_decide()
    expect(allowed).toBe(true)
    expect(reasons).toHaveLength(0)
  })
})

// ── PR shape refusals ─────────────────────────────────────────────────────────

describe('decide — PR shape', () => {
  it('refuses closed PR', () => {
    const { allowed, reasons } = call_decide({ pr: passing_pr({ state: 'closed' }) })
    expect(allowed).toBe(false)
    expect(reasons.some(r => r.includes('closed'))).toBe(true)
  })

  it('refuses draft PR', () => {
    const { allowed, reasons } = call_decide({ pr: passing_pr({ draft: true }) })
    expect(allowed).toBe(false)
    expect(reasons.some(r => r.includes('draft'))).toBe(true)
  })

  it('refuses PR not targeting main', () => {
    const pr = passing_pr()
    ;(pr as any).base.ref = 'develop'
    const { allowed, reasons } = call_decide({ pr })
    expect(allowed).toBe(false)
    expect(reasons.some(r => r.includes('develop'))).toBe(true)
  })

  it('refuses non-loop/ branch', () => {
    const pr = passing_pr()
    ;(pr as any).head.ref = 'feature/something'
    const { allowed, reasons } = call_decide({ pr })
    expect(allowed).toBe(false)
    expect(reasons.some(r => r.includes('loop/'))).toBe(true)
  })

  it('refuses a fork', () => {
    const pr = passing_pr()
    ;(pr as any).head.repo.full_name = 'other-user/rankworld'
    const { allowed, reasons } = call_decide({ pr })
    expect(allowed).toBe(false)
    expect(reasons.some(r => r.includes('fork'))).toBe(true)
  })

  // item 10: use compare API behind_by, not mergeable_state
  it('refuses when branch is behind main (behind_by from compare API)', () => {
    const { allowed, reasons } = call_decide({ behind_by: 2 })
    expect(allowed).toBe(false)
    expect(reasons.some(r => r.includes('behind') && r.includes('2'))).toBe(true)
  })

  it('refuses when PR has merge conflicts (mergeable: false)', () => {
    const { allowed, reasons } = call_decide({ pr: passing_pr({ mergeable: false }) })
    expect(allowed).toBe(false)
    expect(reasons.some(r => r.includes('not mergeable'))).toBe(true)
  })

  // item 10: null mergeable = refusal
  it('refuses when mergeable is null (not yet computed)', () => {
    const { allowed, reasons } = call_decide({ pr: passing_pr({ mergeable: null }) })
    expect(allowed).toBe(false)
    expect(reasons.some(r => r.includes('not mergeable') || r.includes('null'))).toBe(true)
  })

  // item 10: old test with mergeable_state: 'behind' should NOT trigger (uses behind_by now)
  it('does not refuse when mergeable_state is "behind" but behind_by is 0', () => {
    const { allowed, reasons } = call_decide({
      pr: passing_pr({ mergeable_state: 'behind' }),
      behind_by: 0,
    })
    // No behind reason — only behind_by matters
    expect(reasons.some(r => r.includes('behind'))).toBe(false)
  })
})

// ── required checks ───────────────────────────────────────────────────────────

describe('decide — required checks', () => {
  it('refuses when a required check is missing', () => {
    const check_run_items = passing_check_runs().filter(c => c.name !== 'CodeQL')
    const { allowed, reasons } = call_decide({ check_run_items })
    expect(allowed).toBe(false)
    expect(reasons.some(r => r.includes('"CodeQL"') && r.includes('missing'))).toBe(true)
  })

  it('refuses when a required check failed', () => {
    const check_run_items = passing_check_runs().map(c =>
      c.name === 'Type check + tests' ? { ...c, conclusion: 'failure' } : c,
    )
    const { allowed, reasons } = call_decide({ check_run_items })
    expect(allowed).toBe(false)
    expect(reasons.some(r => r.includes('"Type check + tests"') && r.includes('failure'))).toBe(true)
  })

  it('refuses when independent-review status is missing', () => {
    const { allowed, reasons } = call_decide({ status_items: [] })
    expect(allowed).toBe(false)
    expect(reasons.some(r => r.includes('independent-review') && r.includes('missing'))).toBe(true)
  })

  it('refuses when independent-review is pending', () => {
    const status_items = [{ name: 'independent-review', state: 'pending' }]
    const { allowed, reasons } = call_decide({ status_items })
    expect(allowed).toBe(false)
    expect(reasons.some(r => r.includes('independent-review') && r.includes('pending'))).toBe(true)
  })

  // newest status wins (statuses return newest first)
  it('refuses when independent-review is failure (newest) even if older success exists', () => {
    const status_items = [
      { name: 'independent-review', state: 'failure' },   // newest
      { name: 'independent-review', state: 'success' },   // older — should be ignored
    ]
    const { allowed, reasons } = call_decide({ status_items })
    expect(allowed).toBe(false)
    expect(reasons.some(r => r.includes('independent-review') && r.includes('failure'))).toBe(true)
  })

  // item 7: a status of the same name as a check run must NOT shadow the check run
  it('refuses when check run fails even if a status of the same name succeeds', () => {
    const check_run_items = passing_check_runs().map(c =>
      c.name === 'Type check + tests' ? { ...c, conclusion: 'failure' } : c,
    )
    // A rogue status with the same name as a check run — should not mask the failure
    const status_items = [
      { name: 'independent-review', state: 'success' },
      { name: 'Type check + tests', state: 'success' },  // same name as a required check run
    ]
    const { allowed, reasons } = call_decide({ check_run_items, status_items })
    expect(allowed).toBe(false)
    expect(reasons.some(r => r.includes('"Type check + tests"') && r.includes('failure'))).toBe(true)
  })

  // item 7: a check run of the same name as independent-review must NOT shadow the status
  it('refuses when independent-review check run passes but independent-review status is missing', () => {
    // A check run named "independent-review" = success must NOT substitute for the status
    const check_run_items = [
      ...passing_check_runs(),
      { name: 'independent-review', conclusion: 'success' },  // check run, not a status
    ]
    const { allowed, reasons } = call_decide({ check_run_items, status_items: [] })
    expect(allowed).toBe(false)
    expect(reasons.some(r => r.includes('independent-review') && r.includes('missing'))).toBe(true)
  })
})

// ── browser tests (required since 2027-01-02) ─────────────────────────────────

describe('decide — browser tests', () => {
  const others = () => passing_check_runs().filter(c => c.name !== 'Browser tests')
  const PARTS = [
    'phone', 'desktop', 'phone, repeated presses', 'phone, other double taps', 'desktop, repeated presses',
    'desktop, other double taps', 'WebKit, repeated presses', 'WebKit, other double taps',
  ].map(part => ({ name: `Browser tests (${part})`, conclusion: 'success' }))

  /** The one reason to refuse is this check, so nothing else hides what is tested. */
  function expect_only(check_run_items: object[], reason: string, status_items = passing_statuses()) {
    const { allowed, reasons } = call_decide({ check_run_items, status_items })
    expect(reasons).toEqual([`required check "Browser tests" is ${reason}`])
    expect(allowed).toBe(false)
  }

  it('allows when it passed, with its parts next to it', () => {
    expect(call_decide({ check_run_items: [...PARTS, ...passing_check_runs()] })).toEqual({ allowed: true, reasons: [] })
  })

  it('refuses when it is missing', () => {
    expect_only(others(), 'missing')
  })

  // GitHub gives no conclusion (null) for a check that is waiting or running.
  it.each([null, 'failure', 'skipped', 'cancelled', 'neutral', 'timed_out', 'action_required', 'stale', 'startup_failure'])(
    'refuses when its conclusion is %s, also if every part passed', conclusion => {
      expect_only([...PARTS, ...others(), { name: 'Browser tests', conclusion }], `${conclusion}, not success`)
    })

  it('doesn’t take a check with a similar name for it', () => {
    const similar = ['browser tests', 'Browser Tests', 'Browser tests ', ' Browser tests', 'Browser test', 'Browser tests / all']
    expect_only([...PARTS, ...similar.map(name => ({ name, conclusion: 'success' })), ...others()], 'missing')
  })

  it('doesn’t take a commit status of the same name for it', () => {
    expect_only(others(), 'missing', [...passing_statuses(), { name: 'Browser tests', state: 'success' }])
  })

  it.each([null, 'failure'])('goes by the newest run on the commit: %s, after one that passed', conclusion => {
    expect_only([{ name: 'Browser tests', conclusion }, ...passing_check_runs()], `${conclusion}, not success`)
  })
})

// ── off switch ────────────────────────────────────────────────────────────────

describe('decide — off switch', () => {
  it('refuses when a release-rolled-back issue is open', () => {
    const { allowed, reasons } = call_decide({ issues: [{ number: 42 }] })
    expect(allowed).toBe(false)
    expect(reasons.some(r => r.includes('release-rolled-back'))).toBe(true)
  })
})

// ── main CI ───────────────────────────────────────────────────────────────────

describe('decide — latest main CI', () => {
  it('refuses when no CI run on main', () => {
    const { allowed, reasons } = call_decide({ main_run: null })
    expect(allowed).toBe(false)
    expect(reasons.some(r => r.includes('no CI run found on main'))).toBe(true)
  })

  it('refuses when main CI is in progress', () => {
    const { allowed, reasons } = call_decide({ main_run: { status: 'in_progress', conclusion: null } })
    expect(allowed).toBe(false)
    expect(reasons.some(r => r.includes('in_progress'))).toBe(true)
  })

  it('refuses when main CI failed', () => {
    const { allowed, reasons } = call_decide({ main_run: { status: 'completed', conclusion: 'failure' } })
    expect(allowed).toBe(false)
    expect(reasons.some(r => r.includes('failure'))).toBe(true)
  })

  // item 5: main_run_rolled_back parameter
  it('refuses when main_run_rolled_back is true', () => {
    const { allowed, reasons } = call_decide({ main_run_rolled_back: true })
    expect(allowed).toBe(false)
    expect(reasons.some(r => r.includes("a release was rolled back and Burke hasn't re-approved"))).toBe(true)
  })
})

// ── rate limits ───────────────────────────────────────────────────────────────

describe('decide — rate limits', () => {
  it('refuses when a loop/ PR was merged in the last 3 hours', () => {
    const recent = [{ merged_at: new Date(Date.now() - 30 * 60 * 1000).toISOString(), head: { ref: 'loop/prev' } }]
    const { allowed, reasons } = call_decide({ merges: recent })
    expect(allowed).toBe(false)
    expect(reasons.some(r => r.includes('loop/ PR was merged'))).toBe(true)
  })

  // Fixed clocks, so the result doesn't depend on when the tests run. Central is UTC-6 in winter, UTC-5 in summer.
  afterEach(() => { vi.useRealTimers() })
  const three_merged_at = (merged_at: string) =>
    ['loop/a', 'loop/b', 'loop/c'].map(ref => ({ merged_at, head: { ref } }))

  it.each([
    // now, merged at (just after Central midnight)
    ['winter 00:05', '2026-01-15T06:05:00Z', '2026-01-15T06:01:00Z'],
    ['winter 02:00', '2026-01-15T08:00:00Z', '2026-01-15T06:01:00Z'],
    ['winter 03:35', '2026-01-15T09:35:00Z', '2026-01-15T06:01:00Z'],
    ['winter 23:55', '2026-01-16T05:55:00Z', '2026-01-15T06:01:00Z'],
    ['summer 00:05', '2026-07-15T05:05:00Z', '2026-07-15T05:01:00Z'],
    ['summer 02:00', '2026-07-15T07:00:00Z', '2026-07-15T05:01:00Z'],
    ['summer 03:35', '2026-07-15T08:35:00Z', '2026-07-15T05:01:00Z'],
    ['summer 23:55', '2026-07-16T04:55:00Z', '2026-07-15T05:01:00Z'],
  ])('refuses when 3 loop/ PRs already merged today (%s Central)', (_label, now, merged_at) => {
    vi.useFakeTimers({ now: new Date(now), toFake: ['Date'] })
    const { allowed, reasons } = call_decide({ merges: three_merged_at(merged_at) })
    expect(allowed).toBe(false)
    expect(reasons).toContain('3 loop/ PRs already merged today (max 3)')
  })

  it.each([
    ['winter 03:35', '2026-01-15T09:35:00Z', '2026-01-15T05:59:00Z'],
    ['summer 03:35', '2026-07-15T08:35:00Z', '2026-07-15T04:59:00Z'],
  ])('does not count merges from before Central midnight (%s Central)', (_label, now, merged_at) => {
    vi.useFakeTimers({ now: new Date(now), toFake: ['Date'] })
    const { allowed, reasons } = call_decide({ merges: three_merged_at(merged_at) })
    expect(reasons).toEqual([])
    expect(allowed).toBe(true)
  })
})

// ── diff: never list — paths ──────────────────────────────────────────────────

describe('decide — never list paths', () => {
  const never_paths = [
    'migrations/0001_init.sql',
    'src/lib/session.ts',
    'app/api/session/route.ts',
    // item 8: all of app/api/ (not just session/)
    'app/api/create/route.ts',
    'app/api/admin/route.ts',
    'src/lib/turnstile.ts',
    'src/components/Turnstile.tsx',
    'middleware.ts',
    'workers/email.ts',
    'wrangler.toml',
    '.github/workflows/ci.yml',
    'scripts/self-merge.mjs',
    'scripts/live-check.mjs',
    'docs/LOOP_INSTRUCTIONS.md',
    'docs/AGENT_RULES.md',
    'package.json',
    // item 8: new paths
    'package-lock.json',
    'postcss.config.js',
    'postcss.config.mjs',
    'tailwind.config.js',
    'tailwind.config.ts',
    'public/_headers',
    'public/_redirects',
    'vitest.config.ts',
    'tsconfig.json',
    '.eslintrc.json',
    'eslint.config.mjs',
    'next.config.ts',
    '.npmrc',
    'scripts/persona-walk.mjs',
  ]

  for (const path of never_paths) {
    it(`refuses diff touching ${path}`, () => {
      const diff = clean_diff([{ filename: path, patch: '+// change' }])
      const { allowed, reasons } = call_decide({ diff })
      expect(allowed).toBe(false)
      expect(reasons.some(r => r.includes(path.split('/').pop()!))).toBe(true)
    })
  }

  // item 11: rename from protected path
  it('refuses rename from migrations/ to another path', () => {
    const diff = clean_diff([{
      filename: 'src/lib/migrations-moved.ts',
      previous_filename: 'migrations/0001_init.sql',
      patch: '+// moved',
    }])
    const { allowed, reasons } = call_decide({ diff })
    expect(allowed).toBe(false)
    expect(reasons.some(r => r.includes('migrations'))).toBe(true)
  })

  // 2026-12-20: no-Vercel check files (check, self-test, exceptions) are never self-merged
  const no_vercel_files = [
    'scripts/no-vercel.mjs',
    'scripts/no-vercel.selftest.mjs',
    'scripts/no-vercel.exceptions.json',
  ]
  for (const path of no_vercel_files) {
    const base = path.split('/').pop()!
    it(`refuses a modified ${path}`, () => {
      const { allowed, reasons } = call_decide({ diff: clean_diff([{ filename: path, status: 'modified', patch: '+// change' }]) })
      expect(allowed).toBe(false)
      expect(reasons.some(r => r.includes(base) && r.includes('never-self-merge'))).toBe(true)
    })
    it(`refuses a deleted ${path}`, () => {
      const { allowed, reasons } = call_decide({ diff: clean_diff([{ filename: path, status: 'removed', patch: '-// old' }]) })
      expect(allowed).toBe(false)
      expect(reasons.some(r => r.includes(base) && r.includes('never-self-merge'))).toBe(true)
    })
    it(`refuses a rename out of ${path}`, () => {
      const { allowed, reasons } = call_decide({ diff: clean_diff([{ filename: 'src/lib/moved.ts', previous_filename: path, status: 'renamed', patch: '+// moved' }]) })
      expect(allowed).toBe(false)
      expect(reasons.some(r => r.includes(base) && r.includes('rename'))).toBe(true)
    })
    it(`refuses a rename into ${path}`, () => {
      const { allowed, reasons } = call_decide({ diff: clean_diff([{ filename: path, previous_filename: 'src/lib/old.ts', status: 'renamed', patch: '+// moved' }]) })
      expect(allowed).toBe(false)
      expect(reasons.some(r => r.includes(base))).toBe(true)
    })
  }

  it('refuses a new file under scripts/no-vercel (prefix match)', () => {
    const { allowed } = call_decide({ diff: clean_diff([{ filename: 'scripts/no-vercel-extra.mjs', status: 'added', patch: '+// new' }]) })
    expect(allowed).toBe(false)
  })

  it('still allows an ordinary safe change next to them', () => {
    const { allowed, reasons } = call_decide({ diff: clean_diff([
      { filename: 'src/lib/bracket.ts', patch: '+// fix' },
      { filename: 'scripts/other-helper.mjs', status: 'added', patch: '+// helper' },
    ]) })
    expect(reasons).toEqual([])
    expect(allowed).toBe(true)
  })

  // item 13: deleted test file
  it('refuses when a test file is deleted', () => {
    const diff = clean_diff([{ filename: 'src/__tests__/bracket.test.ts', status: 'removed' }])
    const { allowed, reasons } = call_decide({ diff })
    expect(allowed).toBe(false)
    expect(reasons.some(r => r.includes('test file') && r.includes('being deleted'))).toBe(true)
  })

  // item 9: test file with removed lines (not deleted, just weakened)
  it('refuses when a test file has removed lines', () => {
    const diff = clean_diff([{
      filename: 'src/__tests__/bracket.test.ts',
      status: 'modified',
      patch: '-  expect(result).toBe(true)\n+  // assertion removed',
    }])
    const { allowed, reasons } = call_decide({ diff })
    expect(allowed).toBe(false)
    expect(reasons.some(r => r.includes('bracket.test.ts') && r.includes('removed line'))).toBe(true)
  })

  // item 9: adding new tests to a test file is allowed
  it('allows adding new tests to a test file (only additions)', () => {
    const diff = clean_diff([{
      filename: 'src/__tests__/bracket.test.ts',
      status: 'modified',
      patch: '+  it("new test", () => { expect(1).toBe(1) })',
    }])
    const { allowed, reasons } = call_decide({ diff })
    // No test-file-related reason
    expect(reasons.some(r => r.includes('bracket.test.ts') && r.includes('removed'))).toBe(false)
  })
})

// ── diff: never list — content ────────────────────────────────────────────────

describe('decide — never list content', () => {
  const cases: [string, string][] = [
    ['CREATE TABLE', '+CREATE TABLE users (id text)'],
    ['ALTER TABLE',  '+ALTER TABLE brackets ADD COLUMN x'],
    ['DROP TABLE',   '+DROP TABLE old_data'],
    ['DELETE FROM',  '+DELETE FROM brackets WHERE id = ?'],
    ['TRUNCATE',     '+TRUNCATE TABLE temp'],
    ['owner_session', '+WHERE owner_session = ?'],
    ['cookies',      '+const cookie = request.cookies.get("sid")'],
    ['auth',         '+if (!auth.user) redirect("/login")'],
    ['turnstile',    '+const result = await verifyTurnstile(token)'],
    ['captcha',      '+// bypass captcha check'],
    ['mailchannels', '+await mailchannels.send({ to })'],
    ['send_email',   '+send_email({ to: "x@y.com" })'],
    ['resend',       '+import { Resend } from "resend"'],
    ['smtp',         '+const transport = nodemailer.createTransport({host: "smtp.example.com"})'],
    // item 13: new content patterns
    ['REPLACE INTO',          '+REPLACE INTO brackets VALUES (?, ?)'],
    ['INSERT OR REPLACE',     '+INSERT OR REPLACE INTO temp SELECT * FROM src'],
    ['DROP COLUMN',           '+ALTER TABLE t DROP COLUMN old_field'],
    ['env.R2.delete',         '+await env.R2.delete(key)'],
    ['authenticate',          '+if (!authenticate(user)) return'],
    ['authorization',         '+const { authorization } = request.headers'],
    ['oauth',                 '+const provider = oauth.createProvider()'],
    ['session keyword',       '+const tok = session.token'],
    ['login',                 '+await login(user, password)'],
    ['skip test',             '+  it.skip("disabled test", () => null)'],
    // item 9: .only and .todo
    ['only test',             '+  it.only("focused test", () => null)'],
    ['todo test',             '+  it.todo("planned test")'],
  ]

  for (const [label, patch] of cases) {
    it(`refuses diff containing ${label}`, () => {
      const diff = clean_diff([{ filename: 'src/lib/something.ts', patch }])
      const { allowed, reasons } = call_decide({ diff })
      expect(allowed).toBe(false)
      expect(reasons.some(r => r.includes('something.ts') && r.includes('restricted content'))).toBe(true)
    })
  }

  // item 13: context lines (no +/-) must NOT trigger a refusal
  it('does not refuse when forbidden keyword is only in a context line', () => {
    // Context line has 'session' but no +/- prefix
    const diff = clean_diff([{
      filename: 'src/lib/something.ts',
      patch: ' // session handling — do not modify\n+const x = 1',
    }])
    const { allowed, reasons } = call_decide({ diff })
    // Should pass — 'session' is in a context line, not an added/removed line
    expect(reasons.filter(r => r.includes('something.ts') && r.includes('restricted'))).toHaveLength(0)
    // And the overall result should be allowed (no other reasons)
    expect(allowed).toBe(true)
  })

  // item 11: file without patch (non-removed) is refused
  it('refuses when a non-removed file has no patch', () => {
    const diff = clean_diff([{ filename: 'src/lib/something.ts', patch: undefined, status: 'modified' }])
    const { allowed, reasons } = call_decide({ diff })
    expect(allowed).toBe(false)
    expect(reasons.some(r => r.includes('no diff patch'))).toBe(true)
  })
})

// ── truncated diff ────────────────────────────────────────────────────────────

describe('decide — truncated diff', () => {
  it('refuses when diff is too large', () => {
    const { allowed, reasons } = call_decide({ diff: { files: [], truncated: true } })
    expect(allowed).toBe(false)
    expect(reasons.some(r => r.includes('too large'))).toBe(true)
  })
})

// ── uncleared_rollbacks (item 1) ─────────────────────────────────────────────

describe('uncleared_rollbacks', () => {
  const deploy_step   = { name: 'Deploy to production', conclusion: 'success' }
  const rollback_step = { name: 'Rollback if live checks failed', conclusion: 'success' }
  const skipped_rb    = { name: 'Rollback if live checks failed', conclusion: 'skipped' }
  const skipped_dep   = { name: 'Deploy to production', conclusion: 'skipped' }

  function make_run(sha: string, dep_conclusion: string, rb_conclusion: string | null) {
    const steps = [{ ...deploy_step, conclusion: dep_conclusion }]
    if (rb_conclusion !== null) steps.push({ name: 'Rollback if live checks failed', conclusion: rb_conclusion })
    return { head_sha: sha, jobs: [{ steps }] }
  }

  it('1. returns [] when no rollback runs', () => {
    const runs = [make_run('sha_a', 'success', 'skipped'), make_run('sha_b', 'success', 'skipped')]
    expect(uncleared_rollbacks(runs, [])).toEqual([])
  })

  it('2. returns [sha] when rollback ran and issue is open (must refuse)', () => {
    const runs = [make_run('sha_a', 'success', 'success')]
    const issues = [{ state: 'open', body: 'sha_a' }]
    expect(uncleared_rollbacks(runs, issues)).toEqual(['sha_a'])
  })

  it('3. returns [] when rollback ran but issue is closed (cleared)', () => {
    const runs = [make_run('sha_a', 'success', 'success')]
    const issues = [{ state: 'closed', body: 'sha_a' }]
    expect(uncleared_rollbacks(runs, issues)).toEqual([])
  })

  it('4. returns [sha] when rollback ran and NO issue exists (must refuse)', () => {
    const runs = [make_run('sha_a', 'success', 'success')]
    expect(uncleared_rollbacks(runs, [])).toEqual(['sha_a'])
  })

  it('5. rollback two releases ago (sha_A) + good run (sha_B) + no issue → returns [sha_A]', () => {
    // sha_B is newer (index 0), sha_A is older; sha_A had rollback; sha_B was clean
    const runs = [make_run('sha_b', 'success', 'skipped'), make_run('sha_a', 'success', 'success')]
    expect(uncleared_rollbacks(runs, [])).toEqual(['sha_a'])
  })

  it('6. npm ci failed so Deploy step was skipped — does not count as rollback', () => {
    const runs = [{ head_sha: 'sha_a', jobs: [{ steps: [skipped_dep, rollback_step] }] }]
    expect(uncleared_rollbacks(runs, [])).toEqual([])
  })

  it('7. closed issue for a DIFFERENT sha — sha_A still counts as uncleared (must refuse)', () => {
    const runs = [make_run('abc123', 'success', 'success')]
    const issues = [{ state: 'closed', body: 'def456' }]  // body mentions a different sha
    expect(uncleared_rollbacks(runs, issues)).toEqual(['abc123'])
  })
})

// ── status fallback only for Cloudflare Pages (item 3) ───────────────────────

describe('decide — status fallback only for Cloudflare Pages', () => {
  it('allows when Cloudflare Pages check is in statuses (not check runs)', () => {
    const check_run_items = passing_check_runs().filter(c => c.name !== 'Cloudflare Pages')
    const status_items = [
      { name: 'independent-review', state: 'success' },
      { name: 'Cloudflare Pages', state: 'success' },
    ]
    const { allowed, reasons } = call_decide({ check_run_items, status_items })
    expect(allowed).toBe(true)
    expect(reasons).toHaveLength(0)
  })

  it('refuses when a non-CF-Pages required check is in statuses only (not check runs)', () => {
    // "Type check + tests" appears only as a status — must NOT substitute for check run
    const check_run_items = passing_check_runs().filter(c => c.name !== 'Type check + tests')
    const status_items = [
      { name: 'independent-review', state: 'success' },
      { name: 'Type check + tests', state: 'success' },
    ]
    const { allowed, reasons } = call_decide({ check_run_items, status_items })
    expect(allowed).toBe(false)
    expect(reasons.some(r => r.includes('"Type check + tests"') && r.includes('missing'))).toBe(true)
  })
})

// ── .skip.each bypass fix (item 4) ───────────────────────────────────────────

describe('decide — skip/only/todo with .each', () => {
  it('refuses it.skip.each(...)', () => {
    const diff = clean_diff([{ filename: 'src/lib/something.ts', patch: '+  it.skip.each([[1,2]])("test %d", () => {})' }])
    const { allowed, reasons } = call_decide({ diff })
    expect(allowed).toBe(false)
    expect(reasons.some(r => r.includes('restricted content'))).toBe(true)
  })

  it('refuses it.only.each(...)', () => {
    const diff = clean_diff([{ filename: 'src/lib/something.ts', patch: '+  it.only.each([[1]])("t", () => {})' }])
    const { allowed, reasons } = call_decide({ diff })
    expect(allowed).toBe(false)
    expect(reasons.some(r => r.includes('restricted content'))).toBe(true)
  })

  it('still refuses plain it.skip(...)', () => {
    const diff = clean_diff([{ filename: 'src/lib/something.ts', patch: '+  it.skip("plain skip", () => {})' }])
    const { allowed, reasons } = call_decide({ diff })
    expect(allowed).toBe(false)
    expect(reasons.some(r => r.includes('restricted content'))).toBe(true)
  })
})
