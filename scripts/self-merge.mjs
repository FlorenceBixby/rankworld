/**
 * scripts/self-merge.mjs  —  the ONLY way the loop may merge a pull request.
 *
 * IMPORTANT: Run this script from origin/main, never from your own branch.
 * A pull request cannot loosen its own gate.
 *
 * Working command (use this form — process substitution breaks import.meta.url):
 *
 *   D=$(mktemp -d); git show origin/main:scripts/self-merge.mjs > "$D/self-merge.mjs"; node "$D/self-merge.mjs" <pr-number>; rm -rf "$D"
 *
 * gh CLI handles auth — no token env var needed.
 * Optional env: GITHUB_REPOSITORY (defaults to burkeruder/rankworld)
 */

import { execSync } from 'child_process'
import { writeFileSync, unlinkSync, realpathSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'

const REPO        = process.env.GITHUB_REPOSITORY ?? 'burkeruder/rankworld'
const [OWNER, REPO_NAME] = REPO.split('/')

// ── result lines (exported so the loop can verify what success looks like) ────

export const RESULT_LINES = {
  released:        'RESULT: released',
  refused:         'RESULT: refused',
  rolled_back:     'RESULT: rolled back',
  failed:          'RESULT: failed before release',
  unknown:         'RESULT: unknown',
}

// Required checks that must be present AND successful on the PR head commit.
const REQUIRED_CHECKS = [
  'Type check + tests',
  'CodeQL',
  'Analyze (javascript-typescript)',
  'Analyze (actions)',
  'Cloudflare Pages',
  'Browser tests', // the one for all parts together, not "Browser tests (phone)" and the like
]

// Paths that require Burke's approval (never self-merge).
// Also checks file.previous_filename for renames out of protected paths.
const NEVER_PATHS = [
  /^migrations\//,
  /^src\/lib\/session\.ts$/,
  /^app\/api\//,
  /^src\/lib\/turnstile\.ts$/,
  /^src\/components\/Turnstile\.tsx$/,
  /^middleware\.ts$/,
  /^workers\//,
  /^wrangler\.toml$/,
  /^\.github\//,
  /^scripts\/self-merge/,
  /^scripts\/live-check/,
  /^scripts\/no-vercel/, // the no-Vercel check, its self-test and its exceptions file (Burke, 2026-12-20)
  /^docs\/LOOP_INSTRUCTIONS\.md$/,
  /^docs\/AGENT_RULES\.md$/,
  // Toolchain and config files the gate depends on
  /^package\.json$/,
  /^package-lock\.json$/,
  /^postcss\.config\./,
  /^tailwind\.config\./,
  /^public\/_headers$/,
  /^public\/_redirects$/,
  /^vitest\.config\./,
  /^tsconfig[^/]*\.json$/,
  /^\.eslintrc/,
  /^eslint\.config\./,
  /^next\.config\./,
  /^\.npmrc$/,
  /^scripts\/persona-walk\.mjs$/,
]

// Content patterns in added/removed diff lines that require Burke's approval.
// These are checked against `+` and `-` lines only (not context lines).
const NEVER_CONTENT = [
  // Schema-changing or destructive SQL
  /\b(CREATE|ALTER|DROP)\s+(TABLE|INDEX)\b/i,
  /\bDELETE\s+FROM\b/i,
  /\bTRUNCATE\b/i,
  /\bREPLACE\s+INTO\b/i,
  /\bINSERT\s+OR\s+REPLACE\b/i,
  /\bDROP\s+COLUMN\b/i,
  // Session / auth
  /\bowner_session\b/,
  /\b(cookie|cookies)\b/i,
  /\b(auth|sign[\s_-]?in|signin)\b/i,
  /\b(authenticate|authorization|oauth|session|login)\b/i,
  // Turnstile / captcha (no word boundary — appears in camelCase identifiers)
  /turnstile|captcha/i,
  // Email sending
  /\b(mailchannels|send_email|resend|smtp)\b/i,
  // Storage deletes
  /\bR2\.delete\b|\bKV\.delete\b|\b\.delete\(.*bucket\b/i,
  /\benv\.[A-Za-z_][A-Za-z0-9_]*\.delete\s*\(/,
  // Skipped/focused/todo tests (the gate relies on these passing and covering everything)
  /\.(skip|only|todo)\b/,
  /^[+-]\s*(xit|xdescribe|xtest)\s*\(/,
]

const TEST_FILE_RE = /\/__tests__\/|\.test\.[jt]sx?$|\.spec\.[jt]sx?$/

// ── uncleared_rollbacks ───────────────────────────────────────────────────────

/**
 * Returns the head SHAs of releases that were rolled back but not yet cleared
 * by a closed release-rolled-back issue.
 *
 * @param {{ head_sha: string, jobs: object[] }[]} runs   — CI runs (each with jobs)
 * @param {{ state: string, body: string }[]}      issues — release-rolled-back issues (any state)
 * @returns {string[]} uncleared head SHAs (non-empty → refuse self-merge)
 */
export function uncleared_rollbacks(runs, issues) {
  return runs.filter(({ jobs }) => jobs.some(job => {
    const step = name => (job.steps ?? []).find(s => s.name === name)?.conclusion
    const rb = step('Rollback if live checks failed')
    return step('Deploy to production') === 'success' && rb != null && rb !== 'skipped'
  })).filter(({ head_sha }) => {
    const mine = issues.filter(i => i.body?.includes(head_sha))
    return mine.length === 0 || mine.some(i => i.state !== 'closed')
  }).map(r => r.head_sha)
}

// ── central midnight ──────────────────────────────────────────────────────────

/**
 * Returns a Date representing midnight (00:00:00) today in America/Chicago.
 * Uses Intl to get the current Chicago date, then computes elapsed time since
 * midnight to subtract from now. This handles both CST (UTC-6) and CDT (UTC-5).
 */
export function central_midnight() {
  const tz = 'America/Chicago'
  const now = new Date()

  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hour12: false,
  }).formatToParts(now)

  const p = {}
  for (const part of parts) p[part.type] = part.value

  const hour   = Number(p.hour === '24' ? '0' : p.hour)
  const minute = Number(p.minute)
  const second = Number(p.second)

  const elapsed_ms = (hour * 3600 + minute * 60 + second) * 1000
  return new Date(now.getTime() - elapsed_ms)
}

// ── decision function (pure) ──────────────────────────────────────────────────

/**
 * @param {object}   pr                 — GitHub PR object
 * @param {object[]} check_run_items    — check runs only (from /check-runs), newest first
 * @param {object[]} status_items       — commit statuses only (from /statuses), newest first
 * @param {object[]} open_issues        — open issues with label release-rolled-back
 * @param {object|null} latest_main_run — latest CI workflow push run on main
 * @param {object[]} recent_loop_merges — loop/ PRs merged since today Central midnight
 * @param {object}   diff_meta          — { files: [{filename, patch, status, previous_filename?}], truncated: bool }
 * @param {string}   own_repo           — "owner/repo"
 * @param {number}   behind_by          — commits the PR head is behind main (from compare API)
 * @param {boolean}  main_run_rolled_back — true if the latest main CI run triggered a rollback
 * @returns {{ allowed: bool, reasons: string[] }}
 */
export function decide(pr, check_run_items, status_items, open_issues, latest_main_run, recent_loop_merges, diff_meta, own_repo, behind_by = 0, main_run_rolled_back = false) {
  const reasons = []

  // ── PR shape ────────────────────────────────────────────────────────────────
  if (pr.state !== 'open')   reasons.push(`PR is ${pr.state}, not open`)
  if (pr.draft)              reasons.push('PR is a draft')
  if (pr.base.ref !== 'main') reasons.push(`PR targets ${pr.base.ref}, not main`)
  if (!pr.head.ref.startsWith('loop/')) reasons.push(`branch ${pr.head.ref} does not start with loop/`)
  if (pr.head.repo?.full_name !== pr.base.repo?.full_name)
    reasons.push('PR comes from a fork — only same-repo loop/ branches allowed')
  // Use compare API result (not mergeable_state which only works on protected branches)
  if (behind_by > 0) reasons.push(`branch is ${behind_by} commit(s) behind main (needs rebase)`)
  // null means GitHub hasn't computed it yet — refuse to be safe
  if (pr.mergeable !== true) reasons.push(`PR is not mergeable (mergeable=${pr.mergeable})`)

  // ── Required checks (check runs only; keep newest per name) ─────────────────
  // Statuses are a separate GitHub API and use different field names. Keeping
  // them in separate maps prevents a status named "Type check + tests" = success
  // from hiding a failing check run of the same name.
  const cr_map = new Map()
  for (const c of check_run_items) {
    if (!cr_map.has(c.name)) cr_map.set(c.name, c.conclusion)
  }
  // "Cloudflare Pages" may appear as either a check run or a status; check runs first.
  const st_map = new Map()
  for (const s of status_items) {
    if (!st_map.has(s.name)) st_map.set(s.name, s.state)
  }

  for (const name of REQUIRED_CHECKS) {
    // Only "Cloudflare Pages" may fall back to statuses; all others must be check runs.
    const result = cr_map.has(name) ? cr_map.get(name) : (name === 'Cloudflare Pages' ? st_map.get(name) : undefined)
    if (result === undefined) {
      reasons.push(`required check "${name}" is missing`)
    } else if (result !== 'success') {
      reasons.push(`required check "${name}" is ${result}, not success`)
    }
  }

  // ── Independent review status (from commit statuses only) ───────────────────
  const review_status = st_map.get('independent-review')
  if (review_status === undefined)   reasons.push('independent-review commit status is missing')
  else if (review_status !== 'success') reasons.push(`independent-review is ${review_status}, not success`)

  // ── Off switch ───────────────────────────────────────────────────────────────
  if (open_issues.length > 0)
    reasons.push(`self-merge is off: ${open_issues.length} open release-rolled-back issue(s)`)

  // ── Uncleared rollback ───────────────────────────────────────────────────────
  if (main_run_rolled_back) {
    reasons.push("a release was rolled back and Burke hasn't re-approved")
  }

  // ── Latest main CI ───────────────────────────────────────────────────────────
  if (!latest_main_run) {
    reasons.push('no CI run found on main')
  } else if (latest_main_run.status === 'in_progress' || latest_main_run.status === 'queued') {
    reasons.push(`CI on main is ${latest_main_run.status} — wait for it to finish`)
  } else if (latest_main_run.conclusion !== 'success') {
    reasons.push(`latest CI on main concluded ${latest_main_run.conclusion}`)
  }

  // ── Rate limits ──────────────────────────────────────────────────────────────
  const now = Date.now()
  const three_hours_ago = now - 3 * 60 * 60 * 1000
  const midnight_central = central_midnight().getTime()

  const merged_last_3h = recent_loop_merges.filter(
    m => new Date(m.merged_at).getTime() > three_hours_ago,
  )
  const merged_today = recent_loop_merges.filter(
    m => new Date(m.merged_at).getTime() > midnight_central,
  )

  if (merged_last_3h.length >= 1)
    reasons.push(`a loop/ PR was merged ${Math.round((now - new Date(merged_last_3h[0].merged_at).getTime()) / 60000)}m ago — 1 merge per run`)
  if (merged_today.length >= 3)
    reasons.push(`${merged_today.length} loop/ PRs already merged today (max 3)`)

  // ── Diff: never list ─────────────────────────────────────────────────────────
  if (diff_meta.truncated) {
    reasons.push('diff is too large for the API to return whole — refusing for safety')
  } else {
    for (const file of diff_meta.files) {
      // Check both current filename and rename source
      const paths_to_check = [file.filename]
      if (file.previous_filename) paths_to_check.push(file.previous_filename)

      for (const fpath of paths_to_check) {
        for (const pattern of NEVER_PATHS) {
          if (pattern.test(fpath)) {
            const label = fpath === file.filename ? file.filename : `${file.previous_filename} → ${file.filename} (rename)`
            reasons.push(`file ${label} is on the never-self-merge list`)
            break
          }
        }
      }

      // Deleted test files
      if (file.status === 'removed' && TEST_FILE_RE.test(file.filename)) {
        reasons.push(`test file ${file.filename} is being deleted`)
      }

      // Test files with removed lines (loop may add tests, never weaken them)
      if (file.status !== 'removed' && TEST_FILE_RE.test(file.filename)) {
        const removed = (file.patch ?? '').split('\n').filter(l => l.startsWith('-') && !l.startsWith('---'))
        if (removed.length > 0) {
          reasons.push(`test file ${file.filename} has ${removed.length} removed line(s) — only additions allowed`)
        }
      }

      // Content: check only added/removed lines (not context lines)
      if (file.status !== 'removed' && file.patch === undefined) {
        reasons.push(`file ${file.filename} has no diff patch — cannot verify content`)
      }

      const changed_lines = (file.patch ?? '')
        .split('\n')
        .filter(l => (l.startsWith('+') || l.startsWith('-')) && !l.startsWith('+++') && !l.startsWith('---'))
        .join('\n')

      for (const pattern of NEVER_CONTENT) {
        if (pattern.test(changed_lines)) {
          reasons.push(`file ${file.filename} contains restricted content (${pattern.source.slice(0, 40)})`)
          break
        }
      }
    }
  }

  return { allowed: reasons.length === 0, reasons }
}

// ── gh CLI helper ─────────────────────────────────────────────────────────────

// gh CLI handles auth — no token env var needed.

// Node stops a command whose answer is over 1 MB unless told otherwise, and a page of 100 pull
// requests with their descriptions is larger. GitHub's own limits keep a page far below 256 MB.
// Anything over it still throws, which means refuse.
const GH_OPTIONS = { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 1 << 28 }

function gh_get(endpoint) {
  const out = execSync(`gh api '${endpoint}'`, GH_OPTIONS)
  return JSON.parse(out)
}

function gh_post(endpoint, body_obj) {
  const tmp = join(tmpdir(), `gh-body-${Date.now()}.json`)
  try {
    writeFileSync(tmp, JSON.stringify(body_obj))
    const out = execSync(`gh api -X POST '${endpoint}' --input '${tmp}'`, GH_OPTIONS)
    return JSON.parse(out)
  } finally {
    try { unlinkSync(tmp) } catch {}
  }
}

function gh_put(endpoint, body_obj) {
  const tmp = join(tmpdir(), `gh-body-${Date.now()}.json`)
  try {
    writeFileSync(tmp, JSON.stringify(body_obj))
    const out = execSync(`gh api -X PUT '${endpoint}' --input '${tmp}'`, GH_OPTIONS)
    return JSON.parse(out)
  } finally {
    try { unlinkSync(tmp) } catch {}
  }
}

// ── main ──────────────────────────────────────────────────────────────────────

async function main() {
  const pr_number = parseInt(process.argv[2], 10)
  if (isNaN(pr_number)) {
    console.error('Usage: node scripts/self-merge.mjs <pr-number>')
    console.log(RESULT_LINES.unknown)
    process.exit(1)
  }

  console.log(`\n=== self-merge guard: ${OWNER}/${REPO_NAME}#${pr_number} ===\n`)

  // Fetch all data, treating any API error as a refusal
  let pr, check_run_items_raw, status_items_raw, open_issues, main_run, recent_loop_merges, all_files, compare

  try {
    pr = gh_get(`/repos/${OWNER}/${REPO_NAME}/pulls/${pr_number}`)
  } catch (e) { console.error(`REFUSE: could not fetch PR — ${e.message}`); console.log(RESULT_LINES.refused); process.exit(1) }

  const sha = pr.head.sha

  try {
    const cr = gh_get(`/repos/${OWNER}/${REPO_NAME}/commits/${sha}/check-runs?per_page=100`)
    const st = gh_get(`/repos/${OWNER}/${REPO_NAME}/commits/${sha}/statuses?per_page=100`)
    // Keep separate to prevent a status shadowing a check run of the same name.
    status_items_raw    = (st ?? []).map(s => ({ name: s.context, state: s.state }))
    check_run_items_raw = (cr.check_runs ?? []).map(c => ({ name: c.name, conclusion: c.conclusion }))
  } catch (e) { console.error(`REFUSE: could not fetch checks — ${e.message}`); console.log(RESULT_LINES.refused); process.exit(1) }

  try {
    open_issues = gh_get(`/repos/${OWNER}/${REPO_NAME}/issues?state=open&labels=release-rolled-back&per_page=10`)
  } catch (e) { console.error(`REFUSE: could not fetch issues — ${e.message}`); console.log(RESULT_LINES.refused); process.exit(1) }

  try {
    // CI workflow push runs only (not CodeQL or other workflows)
    const runs = gh_get(`/repos/${OWNER}/${REPO_NAME}/actions/workflows/ci.yml/runs?branch=main&event=push&per_page=1`)
    main_run = runs?.workflow_runs?.[0] ?? null
  } catch (e) { console.error(`REFUSE: could not fetch main CI runs — ${e.message}`); console.log(RESULT_LINES.refused); process.exit(1) }

  // Page through recent PRs until we're past today's Central midnight.
  // Lookback = min(midnight_central, now-3h) so that at 12:30 AM we look back 3h
  // rather than stopping at 30-min-old midnight (which could miss late-night merges).
  try {
    const midnight = central_midnight()
    const lookback = new Date(Math.min(midnight.getTime(), Date.now() - 3 * 60 * 60 * 1000))
    all_files = []
    let page = 1
    let done = false
    const loop_merges = []
    while (!done) {
      const prs = gh_get(`/repos/${OWNER}/${REPO_NAME}/pulls?state=closed&per_page=100&page=${page}&sort=updated&direction=desc`)
      for (const p of prs) {
        if (!p.merged_at) continue
        if (new Date(p.updated_at) < lookback) { done = true; break }
        if (p.head.ref.startsWith('loop/')) loop_merges.push(p)
      }
      // Only an empty page ends the list: a short one can have more after it. This repo has closed
      // pull requests, so an empty first page is a wrong answer, not "no recent merges".
      if (prs.length === 0) {
        if (page === 1) throw new Error('the list of closed PRs came back empty')
        break
      }
      page++
    }
    recent_loop_merges = loop_merges
  } catch (e) { console.error(`REFUSE: could not fetch recent PRs — ${e.message}`); console.log(RESULT_LINES.refused); process.exit(1) }

  // Page through PR files; require count matches pr.changed_files
  try {
    let file_page = 1
    while (true) {
      const files = gh_get(`/repos/${OWNER}/${REPO_NAME}/pulls/${pr_number}/files?per_page=100&page=${file_page}`)
      all_files = all_files.concat(files)
      if (files.length < 100) break
      file_page++
    }
  } catch (e) { console.error(`REFUSE: could not fetch diff — ${e.message}`); console.log(RESULT_LINES.refused); process.exit(1) }

  // Compare to get behind_by
  let behind_by = 0
  try {
    compare = gh_get(`/repos/${OWNER}/${REPO_NAME}/compare/main...${sha}`)
    behind_by = compare.behind_by ?? 0
  } catch (e) { console.error(`REFUSE: could not fetch compare — ${e.message}`); console.log(RESULT_LINES.refused); process.exit(1) }

  const truncated = all_files.length !== pr.changed_files
  const diff_meta = { files: all_files, truncated }

  if (truncated) {
    console.error(`File count mismatch: fetched ${all_files.length}, PR reports ${pr.changed_files}`)
  }

  // Check for uncleared rollbacks across all recent main runs (not just latest).
  // If any release was rolled back and no closed issue covers it, refuse.
  // Any API error → refuse (never silently skip).
  let main_run_rolled_back = false
  try {
    const all_runs_data = gh_get(`/repos/${OWNER}/${REPO_NAME}/actions/workflows/ci.yml/runs?branch=main&event=push&per_page=20`)
    const workflow_runs = all_runs_data.workflow_runs ?? []
    const runs_with_jobs = await Promise.all(
      workflow_runs.map(async r => {
        const jobs_data = gh_get(`/repos/${OWNER}/${REPO_NAME}/actions/runs/${r.id}/jobs?filter=all&per_page=100`)
        return { head_sha: r.head_sha, jobs: jobs_data.jobs ?? [] }
      })
    )
    const all_issues_data = gh_get(`/repos/${OWNER}/${REPO_NAME}/issues?state=all&labels=release-rolled-back&per_page=100`)
    const all_issues = Array.isArray(all_issues_data) ? all_issues_data : []
    main_run_rolled_back = uncleared_rollbacks(runs_with_jobs, all_issues).length > 0
  } catch (e) {
    console.error(`REFUSE: could not check for uncleared rollbacks — ${e.message}`)
    console.log(RESULT_LINES.refused)
    process.exit(1)
  }

  // ── decision ─────────────────────────────────────────────────────────────────
  const { allowed, reasons } = decide(
    pr, check_run_items_raw, status_items_raw, open_issues, main_run,
    recent_loop_merges, diff_meta, `${OWNER}/${REPO_NAME}`, behind_by, main_run_rolled_back,
  )

  if (!allowed) {
    console.log('REFUSED. Reasons:')
    reasons.forEach(r => console.log(`  ✗ ${r}`))
    console.log(`\nThis pull request must wait for Burke.`)
    console.log(RESULT_LINES.refused)
    process.exit(1)
  }

  // ── merge ─────────────────────────────────────────────────────────────────────
  console.log('All checks passed. Merging with --squash...')

  let merge_result
  try {
    merge_result = gh_put(`/repos/${OWNER}/${REPO_NAME}/pulls/${pr_number}/merge`, {
      merge_method: 'squash',
      sha,
    })
  } catch (e) {
    console.error(`Merge failed: ${e.message}`)
    console.log(RESULT_LINES.failed)
    process.exit(1)
  }

  console.log(`Merged: ${merge_result.sha}`)

  // ── wait for CI on main (CI workflow push runs, exact SHA match) ──────────────
  // After merge, look for a CI run whose head_sha matches the merge commit exactly.
  // No time-based fallback — that could match a concurrent unrelated run.
  console.log('\nWaiting for CI run on main...')

  let ci_run = null
  for (let i = 0; i < 36; i++) {
    await new Promise(r => setTimeout(r, 10_000))
    try {
      const runs = gh_get(`/repos/${OWNER}/${REPO_NAME}/actions/workflows/ci.yml/runs?branch=main&event=push&per_page=5`)
      const candidate = runs.workflow_runs?.find(r => r.head_sha === merge_result.sha)
      if (candidate) { ci_run = candidate; break }
    } catch (_) { /* retry */ }
  }

  if (!ci_run) {
    console.log('Could not find CI run on main after 6 minutes.')
    console.log(RESULT_LINES.unknown)
    process.exit(1)
  }

  // Wait for it to complete (up to 20 more minutes)
  for (let i = 0; i < 120; i++) {
    if (ci_run.status === 'completed') break
    await new Promise(r => setTimeout(r, 10_000))
    try { ci_run = gh_get(`/repos/${OWNER}/${REPO_NAME}/actions/runs/${ci_run.id}`) } catch (_) {}
  }

  if (ci_run.status !== 'completed') {
    console.log(`CI run ${ci_run.id} did not complete in time (status: ${ci_run.status})`)
    console.log(RESULT_LINES.unknown)
    process.exit(1)
  }

  if (ci_run.conclusion === 'success') {
    console.log(`\n✅ Released. CI run: ${ci_run.html_url}`)
    console.log(RESULT_LINES.released)
    process.exit(0)
  }

  // CI failed — distinguish rolled back vs failed before release.
  // Check for a release-rolled-back issue whose body contains the merge commit SHA.
  let rolled_back = false
  try {
    const issues = gh_get(`/repos/${OWNER}/${REPO_NAME}/issues?state=open&labels=release-rolled-back&per_page=10`)
    rolled_back = (issues ?? []).some(iss => iss.body?.includes(merge_result.sha))
  } catch (_) {}

  if (rolled_back) {
    console.log(`\n⚠️  CI on main failed and a rollback issue was opened. Run: ${ci_run.html_url}`)
    console.log(RESULT_LINES.rolled_back)
    process.exit(1)
  } else {
    console.log(`\n⚠️  CI on main concluded ${ci_run.conclusion}. Run: ${ci_run.html_url}`)
    console.log(RESULT_LINES.failed)
    process.exit(1)
  }
}

// Use realpathSync so macOS /tmp → /private/tmp symlink doesn't break detection.
const _is_main_sm = (() => {
  try { return realpathSync(process.argv[1]) === realpathSync(new URL(import.meta.url).pathname) } catch { return false }
})()
if (_is_main_sm) {
  main().catch(e => { console.error(e); console.log(RESULT_LINES.unknown); process.exit(1) })
}
