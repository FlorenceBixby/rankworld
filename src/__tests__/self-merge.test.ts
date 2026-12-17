import { describe, it, expect } from 'vitest'
import { decide } from '../../scripts/self-merge.mjs'

// ── fixtures ──────────────────────────────────────────────────────────────────

function passing_pr(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    state: 'open',
    draft: false,
    base: { ref: 'main', repo: { full_name: 'FlorenceBixby/rankworld' } },
    head: { ref: 'loop/2026-12-16-fix', sha: 'abc123', repo: { full_name: 'FlorenceBixby/rankworld' } },
    mergeable: true,
    mergeable_state: 'clean',
    ...overrides,
  }
}

function passing_checks() {
  return [
    { name: 'Type check + tests', conclusion: 'success' },
    { name: 'CodeQL', conclusion: 'success' },
    { name: 'Analyze (javascript-typescript)', conclusion: 'success' },
    { name: 'Analyze (actions)', conclusion: 'success' },
    { name: 'Cloudflare Pages', conclusion: 'success' },
    { name: 'independent-review', state: 'success' },
  ]
}

function passing_main_run() {
  return { status: 'completed', conclusion: 'success' }
}

function no_issues() { return [] }

function no_recent_merges() { return [] }

function clean_diff(files: { filename: string; patch?: string }[] = [{ filename: 'src/lib/bracket.ts', patch: '+// fix' }]) {
  return { files, truncated: false }
}

function call_decide(overrides: {
  pr?: object; checks?: object[]; issues?: object[];
  main_run?: object | null; merges?: object[]; diff?: object;
} = {}) {
  return decide(
    overrides.pr ?? passing_pr(),
    overrides.checks ?? passing_checks(),
    overrides.issues ?? no_issues(),
    overrides.main_run !== undefined ? overrides.main_run : passing_main_run(),
    overrides.merges ?? no_recent_merges(),
    overrides.diff ?? clean_diff(),
    'FlorenceBixby/rankworld',
  )
}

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

  it('refuses when branch is behind main', () => {
    const { allowed, reasons } = call_decide({ pr: passing_pr({ mergeable_state: 'behind' }) })
    expect(allowed).toBe(false)
    expect(reasons.some(r => r.includes('behind'))).toBe(true)
  })

  it('refuses when PR has merge conflicts', () => {
    const { allowed, reasons } = call_decide({ pr: passing_pr({ mergeable: false }) })
    expect(allowed).toBe(false)
    expect(reasons.some(r => r.includes('merge conflicts'))).toBe(true)
  })
})

// ── required checks ───────────────────────────────────────────────────────────

describe('decide — required checks', () => {
  it('refuses when a required check is missing', () => {
    const checks = passing_checks().filter(c => c.name !== 'CodeQL')
    const { allowed, reasons } = call_decide({ checks })
    expect(allowed).toBe(false)
    expect(reasons.some(r => r.includes('"CodeQL"') && r.includes('missing'))).toBe(true)
  })

  it('refuses when a required check failed', () => {
    const checks = passing_checks().map(c =>
      c.name === 'Type check + tests' ? { ...c, conclusion: 'failure' } : c,
    )
    const { allowed, reasons } = call_decide({ checks })
    expect(allowed).toBe(false)
    expect(reasons.some(r => r.includes('"Type check + tests"') && r.includes('failure'))).toBe(true)
  })

  it('refuses when independent-review status is missing', () => {
    const checks = passing_checks().filter(c => c.name !== 'independent-review')
    const { allowed, reasons } = call_decide({ checks })
    expect(allowed).toBe(false)
    expect(reasons.some(r => r.includes('independent-review') && r.includes('missing'))).toBe(true)
  })

  it('refuses when independent-review is pending', () => {
    const checks = passing_checks().map(c =>
      c.name === 'independent-review' ? { ...c, state: 'pending' } : c,
    )
    const { allowed, reasons } = call_decide({ checks })
    expect(allowed).toBe(false)
    expect(reasons.some(r => r.includes('independent-review') && r.includes('pending'))).toBe(true)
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
})

// ── rate limits ───────────────────────────────────────────────────────────────

describe('decide — rate limits', () => {
  it('refuses when a loop/ PR was merged in the last 3 hours', () => {
    const recent = [{ merged_at: new Date(Date.now() - 30 * 60 * 1000).toISOString(), head: { ref: 'loop/prev' } }]
    const { allowed, reasons } = call_decide({ merges: recent })
    expect(allowed).toBe(false)
    expect(reasons.some(r => r.includes('loop/ PR was merged'))).toBe(true)
  })

  it('refuses when 3 loop/ PRs already merged today', () => {
    const today = new Date().toISOString()
    const merges = [
      { merged_at: today, head: { ref: 'loop/a' } },
      { merged_at: today, head: { ref: 'loop/b' } },
      { merged_at: today, head: { ref: 'loop/c' } },
    ]
    // Also set last merge to > 3h ago so the per-run check doesn't fire
    merges.forEach(m => { m.merged_at = new Date(Date.now() - 4 * 60 * 60 * 1000).toISOString() })
    // But keep 3 within today (all 4 hours ago is still today in most timezones)
    const { allowed, reasons } = call_decide({ merges })
    expect(allowed).toBe(false)
    expect(reasons.some(r => r.includes('3 loop/ PRs already merged today'))).toBe(true)
  })
})

// ── diff: never list — paths ──────────────────────────────────────────────────

describe('decide — never list paths', () => {
  const never_paths = [
    'migrations/0001_init.sql',
    'src/lib/session.ts',
    'app/api/session/route.ts',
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
  ]

  for (const path of never_paths) {
    it(`refuses diff touching ${path}`, () => {
      const diff = clean_diff([{ filename: path, patch: '+// change' }])
      const { allowed, reasons } = call_decide({ diff })
      expect(allowed).toBe(false)
      expect(reasons.some(r => r.includes(path))).toBe(true)
    })
  }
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
  ]

  for (const [label, patch] of cases) {
    it(`refuses diff containing ${label}`, () => {
      const diff = clean_diff([{ filename: 'src/lib/something.ts', patch }])
      const { allowed, reasons } = call_decide({ diff })
      expect(allowed).toBe(false)
      expect(reasons.some(r => r.includes('something.ts') && r.includes('restricted content'))).toBe(true)
    })
  }
})

// ── truncated diff ────────────────────────────────────────────────────────────

describe('decide — truncated diff', () => {
  it('refuses when diff is too large', () => {
    const { allowed, reasons } = call_decide({ diff: { files: [], truncated: true } })
    expect(allowed).toBe(false)
    expect(reasons.some(r => r.includes('too large'))).toBe(true)
  })
})
