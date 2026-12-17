/**
 * scripts/live-check.mjs
 *
 * Runs read-only live checks against https://rankworld.net and optionally
 * rolls back the Cloudflare Pages production deployment if any check fails.
 *
 * Usage (called from CI):
 *   node scripts/live-check.mjs
 *
 * Required env vars:
 *   DEPLOY_SHA              — the full commit SHA baked into this release
 *   PREV_DEPLOYMENT_ID      — CF Pages deployment ID that was live before this deploy
 *   CLOUDFLARE_API_TOKEN    — CF API token with Cloudflare Pages:Edit scope
 *   CLOUDFLARE_ACCOUNT_ID
 *   GH_TOKEN                — GitHub token with issues:write
 *   GITHUB_RUN_ID           — set by GitHub Actions
 *   GITHUB_SHA              — set by GitHub Actions (same as DEPLOY_SHA, used for issue)
 *   GITHUB_SERVER_URL       — set by GitHub Actions
 *   GITHUB_REPOSITORY       — set by GitHub Actions
 *   ROLLBACK_DRILL          — optional; if "on", checks fail on purpose to prove rollback
 *
 * Exit codes:
 *   0 — all checks passed (or drill was deliberately triggered and rollback succeeded)
 *   1 — checks failed; rollback attempted
 */

import { execSync } from 'child_process'

const CF_ACCOUNT   = process.env.CLOUDFLARE_ACCOUNT_ID
const CF_TOKEN     = process.env.CLOUDFLARE_API_TOKEN
const DEPLOY_SHA   = process.env.DEPLOY_SHA
const PREV_ID      = process.env.PREV_DEPLOYMENT_ID
const GH_TOKEN     = process.env.GH_TOKEN ?? process.env.GITHUB_TOKEN
const REPO         = process.env.GITHUB_REPOSITORY          // owner/repo
const RUN_ID       = process.env.GITHUB_RUN_ID
const SERVER_URL   = process.env.GITHUB_SERVER_URL ?? 'https://github.com'
const IS_DRILL     = process.env.ROLLBACK_DRILL === 'on'
const PROJECT      = 'rankworld'
const PROD_URL     = 'https://rankworld.net'
const CF_API       = 'https://api.cloudflare.com/client/v4'
const RETRY_MAX    = 30   // 30 × 10s = 5 minutes
const RETRY_WAIT   = 10_000

function require_env(name) {
  if (!process.env[name]) {
    console.error(`ERROR: missing required env var ${name}`)
    process.exit(1)
  }
}

// ── helpers ──────────────────────────────────────────────────────────────────

async function fetch_cf(path, opts = {}) {
  const r = await fetch(`${CF_API}${path}`, {
    ...opts,
    headers: {
      Authorization: `Bearer ${CF_TOKEN}`,
      'Content-Type': 'application/json',
      ...(opts.headers ?? {}),
    },
  })
  const body = await r.json()
  if (!body.success) {
    throw new Error(`CF API ${path} failed: ${JSON.stringify(body.errors)}`)
  }
  return body.result
}

async function fetch_gh(path, opts = {}) {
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
    throw new Error(`GitHub API ${path} returned ${r.status}: ${text}`)
  }
  return r.json()
}

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms))
}

// ── live checks ──────────────────────────────────────────────────────────────

/**
 * Returns { passed: bool, failures: string[] }
 * Pure-ish: takes a fetcher and retry_delay_ms for testability.
 */
export async function run_live_checks(fetcher = fetch, sha = DEPLOY_SHA, is_drill = IS_DRILL, retry_delay_ms = RETRY_WAIT) {
  const failures = []

  if (is_drill) {
    failures.push('DRILL: live checks deliberately failed to test rollback')
    return { passed: false, failures }
  }

  // 1. Wait for the new SHA to appear (up to 5 min)
  console.log(`Waiting for rankworld.net to show SHA ${sha}...`)
  let sha_seen = false
  for (let i = 0; i < RETRY_MAX; i++) {
    try {
      const r = await fetcher(`${PROD_URL}/`, { signal: AbortSignal.timeout(15_000) })
      const body = await r.text()
      if (body.includes(`content="${sha}"`)) { sha_seen = true; break }
      console.log(`  attempt ${i + 1}/${RETRY_MAX}: SHA not visible yet`)
    } catch (e) {
      console.log(`  attempt ${i + 1}/${RETRY_MAX}: fetch error — ${e.message}`)
    }
    if (i < RETRY_MAX - 1) await sleep(retry_delay_ms)
  }
  if (!sha_seen) failures.push(`SHA ${sha} never appeared in x-deploy-sha meta tag after ${RETRY_MAX * RETRY_WAIT / 1000}s`)

  // 2. Real content on /
  try {
    const r = await fetcher(`${PROD_URL}/`, { signal: AbortSignal.timeout(15_000) })
    const body = await r.text()
    if (!body.includes('Rank anything')) failures.push('/ missing "Rank anything"')
    if (!body.includes('rankworld'))    failures.push('/ missing "rankworld"')
  } catch (e) { failures.push(`/ fetch failed: ${e.message}`) }

  // 3. /create
  try {
    const r = await fetcher(`${PROD_URL}/create`, { signal: AbortSignal.timeout(15_000) })
    if (r.status !== 200) failures.push(`/create returned ${r.status}`)
  } catch (e) { failures.push(`/create fetch failed: ${e.message}`) }

  // 4. /browse
  try {
    const r = await fetcher(`${PROD_URL}/browse`, { signal: AbortSignal.timeout(15_000) })
    if (r.status !== 200) failures.push(`/browse returned ${r.status}`)
  } catch (e) { failures.push(`/browse fetch failed: ${e.message}`) }

  // 5. /api/brackets — 200 + valid JSON + at least one bracket
  try {
    const r = await fetcher(`${PROD_URL}/api/brackets`, { signal: AbortSignal.timeout(15_000) })
    if (r.status !== 200) {
      failures.push(`/api/brackets returned ${r.status}`)
    } else {
      const data = await r.json()
      if (!Array.isArray(data?.brackets)) failures.push('/api/brackets response missing brackets array')
      else if (data.brackets.length === 0) failures.push('/api/brackets returned empty brackets array')
    }
  } catch (e) { failures.push(`/api/brackets fetch failed: ${e.message}`) }

  // 6. One real bracket page — use the first bracket from the API
  try {
    const r = await fetcher(`${PROD_URL}/api/brackets`, { signal: AbortSignal.timeout(15_000) })
    if (r.ok) {
      const data = await r.json()
      const first = data?.brackets?.[0]
      if (first?.id) {
        const br = await fetcher(`${PROD_URL}/b/${first.id}`, { signal: AbortSignal.timeout(15_000) })
        if (br.status !== 200) failures.push(`/b/${first.id} returned ${br.status}`)
      }
    }
  } catch (e) { failures.push(`bracket page fetch failed: ${e.message}`) }

  // 7. Security headers
  try {
    const r = await fetcher(`${PROD_URL}/`, { signal: AbortSignal.timeout(15_000) })
    if (!r.headers.get('x-frame-options'))        failures.push('X-Frame-Options header missing')
    if (!r.headers.get('x-content-type-options')) failures.push('X-Content-Type-Options header missing')
    if (!r.headers.get('strict-transport-security')) failures.push('Strict-Transport-Security header missing')
  } catch (e) { failures.push(`security header check failed: ${e.message}`) }

  // 8. No Turnstile test sitekey on prod
  try {
    const r = await fetcher(`${PROD_URL}/`, { signal: AbortSignal.timeout(15_000) })
    const body = await r.text()
    if (body.includes('1x00000000000000000000AA')) failures.push('Turnstile TEST sitekey found on rankworld.net')
  } catch (e) { failures.push(`Turnstile sitekey check failed: ${e.message}`) }

  return { passed: failures.length === 0, failures }
}

// ── rollback ─────────────────────────────────────────────────────────────────

/**
 * Returns { success: bool, error?: string }
 * Exported for tests; takes optional CF fetcher.
 */
export async function rollback_to(deployment_id, cf_fetcher = fetch_cf, poll_delay_ms = 5_000) {
  try {
    console.log(`Rolling back to deployment ${deployment_id}...`)
    await cf_fetcher(
      `/accounts/${CF_ACCOUNT}/pages/projects/${PROJECT}/deployments/${deployment_id}/rollback`,
      { method: 'POST' },
    )
    // Confirm it's live
    for (let i = 0; i < 12; i++) {
      await sleep(poll_delay_ms)
      try {
        const deployments = await cf_fetcher(
          `/accounts/${CF_ACCOUNT}/pages/projects/${PROJECT}/deployments?env=production`,
        )
        const live = Array.isArray(deployments) ? deployments[0] : deployments
        if (live?.id === deployment_id && live?.latest_stage?.status === 'success') {
          console.log(`Rollback confirmed: deployment ${deployment_id} is live`)
          // Quick site check
          const r = await fetch(`${PROD_URL}/`, { signal: AbortSignal.timeout(10_000) })
          if (r.ok) return { success: true }
          return { success: false, error: 'rollback deployed but site not answering' }
        }
      } catch (_) { /* retry */ }
    }
    return { success: false, error: 'rollback timed out waiting for deployment to go live' }
  } catch (e) {
    return { success: false, error: e.message }
  }
}

// ── get current deployment ID ─────────────────────────────────────────────────

export async function get_live_deployment_id(cf_fetcher = fetch_cf) {
  const deployments = await cf_fetcher(
    `/accounts/${CF_ACCOUNT}/pages/projects/${PROJECT}/deployments?env=production`,
  )
  const live = Array.isArray(deployments) ? deployments[0] : deployments
  if (!live?.id) throw new Error('Could not determine live deployment ID')
  return live.id
}

// ── open GitHub issue ─────────────────────────────────────────────────────────

async function open_issue(title, body) {
  const [owner, repo] = REPO.split('/')
  return fetch_gh(`/repos/${owner}/${repo}/issues`, {
    method: 'POST',
    body: JSON.stringify({
      title,
      body,
      labels: ['release-rolled-back'],
    }),
  })
}

// ── main ──────────────────────────────────────────────────────────────────────

if (process.argv[1] === new URL(import.meta.url).pathname) {
  ;['DEPLOY_SHA','PREV_DEPLOYMENT_ID','CLOUDFLARE_API_TOKEN','CLOUDFLARE_ACCOUNT_ID',
    'GH_TOKEN','GITHUB_RUN_ID','GITHUB_REPOSITORY'].forEach(require_env)

  const run_url = `${SERVER_URL}/${REPO}/actions/runs/${RUN_ID}`

  const { passed, failures } = await run_live_checks()

  if (passed) {
    console.log('✅ All live checks passed.')
    process.exit(0)
  }

  console.error(`\n❌ Live checks failed:\n${failures.map(f => `  - ${f}`).join('\n')}`)

  // Only roll back if the new deployment actually landed.
  // If PREV_DEPLOYMENT_ID is still live, nothing changed — don't touch it.
  let current_id
  try {
    current_id = await get_live_deployment_id()
  } catch (e) {
    console.error(`Could not read current deployment ID: ${e.message}`)
    console.error('Skipping rollback (cannot confirm anything changed)')
    process.exit(1)
  }

  if (current_id === PREV_ID) {
    console.log(`Live deployment is still ${PREV_ID} — wrangler deploy failed; no rollback needed`)
    process.exit(1)
  }

  const rb = await rollback_to(PREV_ID)

  const prefix = IS_DRILL ? 'DRILL: ' : ''
  const title = rb.success
    ? `${prefix}Release rolled back — ${GITHUB_SHA?.slice(0, 7) ?? DEPLOY_SHA.slice(0, 7)}`
    : `${prefix}Rollback FAILED — ${GITHUB_SHA?.slice(0, 7) ?? DEPLOY_SHA.slice(0, 7)}`

  const body = [
    `**Commit:** ${DEPLOY_SHA}`,
    `**Run:** ${run_url}`,
    ``,
    `**Failed checks:**`,
    ...failures.map(f => `- ${f}`),
    ``,
    rb.success
      ? `**Rollback:** ✅ Reverted to deployment \`${PREV_ID}\``
      : `**Rollback:** ❌ Failed — ${rb.error}`,
    ``,
    rb.success
      ? `Self-merge is now disabled until Burke closes this issue (re-approval).`
      : `⚠️  Rollback failed. Manual intervention required.`,
  ].join('\n')

  try {
    const issue = await open_issue(title, body)
    console.log(`Issue opened: ${issue.html_url}`)
  } catch (e) {
    console.error(`Could not open issue: ${e.message}`)
  }

  process.exit(1)
}
