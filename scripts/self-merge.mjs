/**
 * scripts/self-merge.mjs  —  the ONLY way the loop may merge a pull request.
 *
 * IMPORTANT: The loop must run this script from origin/main, never from its
 * own branch. A pull request cannot loosen its own gate.
 *
 *   git fetch origin main
 *   node origin/main:scripts/self-merge.mjs <pr-number>
 *
 * Or, equivalently, check out the script from origin/main before calling it:
 *   git show origin/main:scripts/self-merge.mjs | node - <pr-number>
 *
 * Required env vars: GH_TOKEN (issues:read + pull_requests:write + statuses:read)
 * Optional:          GITHUB_REPOSITORY (defaults to FlorenceBixby/rankworld)
 */

import { execSync } from 'child_process'

const REPO        = process.env.GITHUB_REPOSITORY ?? 'FlorenceBixby/rankworld'
const GH_TOKEN    = process.env.GH_TOKEN ?? process.env.GITHUB_TOKEN
const [OWNER, REPO_NAME] = REPO.split('/')

// Required checks that must be present AND successful on the PR head commit.
// Deploy jobs are expected to skip on PR branches — they are not listed here.
const REQUIRED_CHECKS = [
  'Type check + tests',
  'CodeQL',
  'Analyze (javascript-typescript)',
  'Analyze (actions)',
  'Cloudflare Pages',
]

// Paths that require Burke's approval (never self-merge)
const NEVER_PATHS = [
  /^migrations\//,
  /^src\/lib\/session\.ts$/,
  /^app\/api\/session\//,
  /^src\/lib\/turnstile\.ts$/,
  /^src\/components\/Turnstile\.tsx$/,
  /^middleware\.ts$/,
  /^workers\//,
  /^wrangler\.toml$/,
  /^\.github\//,
  /^scripts\/self-merge/,
  /^scripts\/live-check/,
  /^docs\/LOOP_INSTRUCTIONS\.md$/,
  /^docs\/AGENT_RULES\.md$/,
]

// Content patterns in diff lines that require Burke's approval
const NEVER_CONTENT = [
  // Schema-changing or destructive SQL
  /\b(CREATE|ALTER|DROP)\s+(TABLE|INDEX)\b/i,
  /\bDELETE\s+FROM\b/i,
  /\bTRUNCATE\b/i,
  // Session / auth
  /\bowner_session\b/,
  /\b(cookie|cookies)\b/i,
  /\b(auth|sign[\s_-]?in|signin)\b/i,
  // Turnstile / captcha (no word boundary — appears in camelCase identifiers)
  /turnstile|captcha/i,
  // Email sending
  /\b(mailchannels|send_email|resend|smtp)\b/i,
  // Storage deletes
  /\bR2\.delete\b|\bKV\.delete\b|\b\.delete\(.*bucket\b/i,
]

// ── helpers ───────────────────────────────────────────────────────────────────

function require_env() {
  if (!GH_TOKEN) { console.error('ERROR: GH_TOKEN not set'); process.exit(1) }
}

async function gh(path, opts = {}) {
  const r = await fetch(`https://api.github.com${path}`, {
    ...opts,
    headers: {
      Authorization: `Bearer ${GH_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(opts.headers ?? {}),
    },
  })
  if (!r.ok) {
    const text = await r.text()
    throw new Error(`GitHub API ${path} returned ${r.status}: ${text.slice(0, 300)}`)
  }
  return r.json()
}

/** Returns current Central time as a Date (approximation via UTC offset). */
function central_now() {
  // Central is UTC-6 (CST) or UTC-5 (CDT). Use UTC-6 for conservative daily count.
  const offset_ms = 6 * 60 * 60 * 1000
  return new Date(Date.now() - offset_ms)
}

/** Returns midnight Central today as a Date. */
function central_midnight() {
  const c = central_now()
  return new Date(Date.UTC(c.getUTCFullYear(), c.getUTCMonth(), c.getUTCDate()))
}

// ── decision function (pure — takes all data, returns refusal reasons) ─────────

/**
 * Decides whether a merge is allowed.
 *
 * @param {object} pr           — GitHub PR object
 * @param {object[]} check_runs — combined check runs + statuses on pr.head.sha
 * @param {object[]} open_issues — open issues with label release-rolled-back
 * @param {object|null} latest_main_run — latest CI run on main
 * @param {object[]} recent_loop_merges — loop/ PRs merged today / in last 3h
 * @param {object} diff_meta    — { files: [{filename, patch}], truncated: bool }
 * @param {string} own_repo     — "owner/repo" of this repository
 * @returns {{ allowed: bool, reasons: string[] }}
 */
export function decide(pr, check_runs, open_issues, latest_main_run, recent_loop_merges, diff_meta, own_repo) {
  const reasons = []

  // ── PR shape ────────────────────────────────────────────────────────────────
  if (pr.state !== 'open')   reasons.push(`PR is ${pr.state}, not open`)
  if (pr.draft)              reasons.push('PR is a draft')
  if (pr.base.ref !== 'main') reasons.push(`PR targets ${pr.base.ref}, not main`)
  if (!pr.head.ref.startsWith('loop/')) reasons.push(`branch ${pr.head.ref} does not start with loop/`)
  // Fork check: head repo full_name must equal base repo full_name
  if (pr.head.repo?.full_name !== pr.base.repo?.full_name)
    reasons.push('PR comes from a fork — only same-repo loop/ branches allowed')
  // Up to date with main
  if (pr.mergeable_state === 'behind') reasons.push('branch is behind main (needs rebase)')
  if (pr.mergeable === false)          reasons.push('branch has merge conflicts')

  // ── Required checks ─────────────────────────────────────────────────────────
  const check_map = new Map() // name → { conclusion, state }
  for (const c of check_runs) {
    // check_runs use conclusion; commit statuses use state
    const result = c.conclusion ?? c.state
    check_map.set(c.name, result)
  }
  for (const name of REQUIRED_CHECKS) {
    if (!check_map.has(name)) {
      reasons.push(`required check "${name}" is missing`)
    } else if (check_map.get(name) !== 'success') {
      reasons.push(`required check "${name}" is ${check_map.get(name)}, not success`)
    }
  }

  // ── Independent review status ────────────────────────────────────────────────
  const review_status = check_map.get('independent-review')
  if (review_status === undefined)   reasons.push('independent-review commit status is missing')
  else if (review_status !== 'success') reasons.push(`independent-review is ${review_status}, not success`)

  // ── Off switch: open release-rolled-back issue ───────────────────────────────
  if (open_issues.length > 0)
    reasons.push(`self-merge is off: ${open_issues.length} open release-rolled-back issue(s)`)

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
    reasons.push(`a loop/ PR was merged ${Math.round((now - new Date(merged_last_3h[0].merged_at).getTime()) / 60000)}m ago — 1 merge per run, runs are 4-5h apart`)
  if (merged_today.length >= 3)
    reasons.push(`${merged_today.length} loop/ PRs already merged today (max 3)`)

  // ── Diff: never list ─────────────────────────────────────────────────────────
  if (diff_meta.truncated) {
    reasons.push('diff is too large for the API to return whole — refusing for safety')
  } else {
    for (const file of diff_meta.files) {
      for (const pattern of NEVER_PATHS) {
        if (pattern.test(file.filename)) {
          reasons.push(`file ${file.filename} is on the never-self-merge list`)
          break
        }
      }
      const patch = file.patch ?? ''
      for (const pattern of NEVER_CONTENT) {
        if (pattern.test(patch)) {
          reasons.push(`file ${file.filename} contains restricted content (${pattern.source.slice(0, 40)})`)
          break
        }
      }
    }
  }

  return { allowed: reasons.length === 0, reasons }
}

// ── main ──────────────────────────────────────────────────────────────────────

async function main() {
  require_env()

  const pr_number = parseInt(process.argv[2], 10)
  if (isNaN(pr_number)) {
    console.error('Usage: node scripts/self-merge.mjs <pr-number>')
    process.exit(1)
  }

  console.log(`\n=== self-merge guard: ${OWNER}/${REPO_NAME}#${pr_number} ===\n`)

  // Fetch all data, treating any API error as a refusal
  let pr, check_runs_raw, statuses_raw, open_issues, main_runs, recent_prs, diff_raw

  try {
    pr = await gh(`/repos/${OWNER}/${REPO_NAME}/pulls/${pr_number}`)
  } catch (e) { console.error(`REFUSE: could not fetch PR — ${e.message}`); process.exit(1) }

  const sha = pr.head.sha

  try {
    const [cr, st] = await Promise.all([
      gh(`/repos/${OWNER}/${REPO_NAME}/commits/${sha}/check-runs?per_page=100`),
      gh(`/repos/${OWNER}/${REPO_NAME}/commits/${sha}/statuses?per_page=100`),
    ])
    // Normalize: check_runs have {name, conclusion}, statuses have {context→name, state}
    check_runs_raw = [
      ...(cr.check_runs ?? []).map(c => ({ name: c.name, conclusion: c.conclusion })),
      ...(st ?? []).map(s => ({ name: s.context, state: s.state })),
    ]
  } catch (e) { console.error(`REFUSE: could not fetch checks — ${e.message}`); process.exit(1) }

  try {
    open_issues = await gh(
      `/repos/${OWNER}/${REPO_NAME}/issues?state=open&labels=release-rolled-back&per_page=10`,
    )
  } catch (e) { console.error(`REFUSE: could not fetch issues — ${e.message}`); process.exit(1) }

  try {
    main_runs = await gh(
      `/repos/${OWNER}/${REPO_NAME}/actions/runs?branch=main&per_page=5`,
    )
  } catch (e) { console.error(`REFUSE: could not fetch main CI runs — ${e.message}`); process.exit(1) }

  const latest_main_run = main_runs?.workflow_runs?.[0] ?? null

  try {
    // Fetch recently merged PRs from loop/ branches
    recent_prs = await gh(
      `/repos/${OWNER}/${REPO_NAME}/pulls?state=closed&per_page=20&sort=updated&direction=desc`,
    )
  } catch (e) { console.error(`REFUSE: could not fetch recent PRs — ${e.message}`); process.exit(1) }

  const recent_loop_merges = (recent_prs ?? []).filter(
    p => p.merged_at && p.head.ref.startsWith('loop/'),
  )

  try {
    diff_raw = await gh(`/repos/${OWNER}/${REPO_NAME}/pulls/${pr_number}/files?per_page=300`)
  } catch (e) { console.error(`REFUSE: could not fetch diff — ${e.message}`); process.exit(1) }

  // GitHub marks the list as incomplete if there are > 300 files
  const diff_meta = {
    files: Array.isArray(diff_raw) ? diff_raw : [],
    truncated: !Array.isArray(diff_raw) || diff_raw.length >= 300,
  }

  // ── decision ─────────────────────────────────────────────────────────────────
  const { allowed, reasons } = decide(
    pr, check_runs_raw, open_issues, latest_main_run,
    recent_loop_merges, diff_meta, `${OWNER}/${REPO_NAME}`,
  )

  if (!allowed) {
    console.log('REFUSED. Reasons:')
    reasons.forEach(r => console.log(`  ✗ ${r}`))
    console.log('\nThis pull request must wait for Burke.')
    process.exit(1)
  }

  // ── merge ─────────────────────────────────────────────────────────────────────
  console.log('All checks passed. Merging with --squash...')

  let merge_result
  try {
    merge_result = await gh(`/repos/${OWNER}/${REPO_NAME}/pulls/${pr_number}/merge`, {
      method: 'PUT',
      body: JSON.stringify({
        merge_method: 'squash',
        sha: sha,  // --match-head-commit equivalent
      }),
    })
  } catch (e) {
    console.error(`Merge failed: ${e.message}`)
    process.exit(1)
  }

  console.log(`Merged: ${merge_result.sha}`)

  // ── wait for CI on main and report ───────────────────────────────────────────
  console.log('\nWaiting for CI run on main...')

  let ci_run = null
  for (let i = 0; i < 36; i++) {  // up to 6 minutes to find the run
    await new Promise(r => setTimeout(r, 10_000))
    try {
      const runs = await gh(
        `/repos/${OWNER}/${REPO_NAME}/actions/runs?branch=main&per_page=5`,
      )
      const candidate = runs.workflow_runs?.find(
        r => r.head_sha === merge_result.sha ||
             new Date(r.created_at).getTime() > Date.now() - 7 * 60 * 1000,
      )
      if (candidate) { ci_run = candidate; break }
    } catch (_) { /* retry */ }
  }

  if (!ci_run) {
    console.log('Could not find CI run on main after 6 minutes.')
    process.exit(0)
  }

  // Wait for it to complete (up to 20 more minutes)
  for (let i = 0; i < 120; i++) {
    if (ci_run.status === 'completed') break
    await new Promise(r => setTimeout(r, 10_000))
    try {
      ci_run = await gh(`/repos/${OWNER}/${REPO_NAME}/actions/runs/${ci_run.id}`)
    } catch (_) { /* retry */ }
  }

  if (ci_run.status !== 'completed') {
    console.log(`CI run ${ci_run.id} did not complete in time (status: ${ci_run.status})`)
    process.exit(0)
  }

  const run_url = `${ci_run.html_url}`
  if (ci_run.conclusion === 'success') {
    console.log(`\n✅ Released. CI run: ${run_url}`)
    process.exit(0)
  } else if (ci_run.conclusion === 'failure') {
    // Check if the deploy-prod job opened a release-rolled-back issue
    console.log(`\n⚠️  CI on main concluded ${ci_run.conclusion}. CI may have rolled back.`)
    console.log(`Run: ${run_url}`)
    process.exit(1)
  } else {
    console.log(`\nCI concluded: ${ci_run.conclusion}. Run: ${run_url}`)
    process.exit(ci_run.conclusion === 'success' ? 0 : 1)
  }
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  main().catch(e => { console.error(e); process.exit(1) })
}
