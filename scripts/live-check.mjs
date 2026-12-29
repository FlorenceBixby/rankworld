/**
 * scripts/live-check.mjs
 *
 * Two subcommands (called from CI as separate steps):
 *
 *   node scripts/live-check.mjs check
 *     Runs live checks against https://rankworld.net.
 *     Required env: DEPLOY_SHA, ROLLBACK_DRILL (optional)
 *     Exit 0 = all checks passed. Exit 1 = checks failed.
 *
 *   node scripts/live-check.mjs rollback
 *     Reads current deployment ID, rolls back to PREV_DEPLOYMENT_ID if changed,
 *     and opens a GitHub issue.  Does NOT re-run live checks.
 *     Required env: PREV_DEPLOYMENT_ID, CLOUDFLARE_API_TOKEN,
 *       CLOUDFLARE_ACCOUNT_ID, GH_TOKEN (or GITHUB_TOKEN), GITHUB_RUN_ID,
 *       GITHUB_REPOSITORY, DEPLOY_SHA
 *     Optional env: GITHUB_SERVER_URL, ROLLBACK_DRILL
 */

import { realpathSync } from 'fs'

const CF_ACCOUNT  = process.env.CLOUDFLARE_ACCOUNT_ID
const CF_TOKEN    = process.env.CLOUDFLARE_API_TOKEN
const DEPLOY_SHA  = process.env.DEPLOY_SHA
const PREV_ID     = process.env.PREV_DEPLOYMENT_ID
const GH_TOKEN    = process.env.GH_TOKEN ?? process.env.GITHUB_TOKEN
const REPO        = process.env.GITHUB_REPOSITORY
const RUN_ID      = process.env.GITHUB_RUN_ID
const SERVER_URL  = process.env.GITHUB_SERVER_URL ?? 'https://github.com'
const IS_DRILL    = process.env.ROLLBACK_DRILL === 'on'
const PROJECT     = 'rankworld'
const PROD_URL    = 'https://rankworld.net'
const CF_API      = 'https://api.cloudflare.com/client/v4'
const RETRY_MAX   = 30   // 30 × 10s = 5 minutes (SHA wait)
const RETRY_WAIT  = 10_000
const READY_PAUSES = 6   // 6 × 10s = 1 more minute for routes that aren't ready yet, shared by all of them

// ── helpers ───────────────────────────────────────────────────────────────────

function require_env(...names) {
  for (const name of names) {
    if (!process.env[name]) {
      console.error(`ERROR: missing required env var ${name}`)
      process.exit(1)
    }
  }
}

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms))
}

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
  if (!body.success) throw new Error(`CF API ${path} failed: ${JSON.stringify(body.errors)}`)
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

/** Retry a fn up to `attempts` times, returning its result or throwing after the last. */
async function with_retries(fn, attempts, delay_ms = 0) {
  let last_err
  for (let i = 0; i < attempts; i++) {
    try { return await fn() } catch (e) {
      last_err = e
      if (i < attempts - 1 && delay_ms > 0) await sleep(delay_ms)
    }
  }
  throw last_err
}

// ── live checks ───────────────────────────────────────────────────────────────

/**
 * Returns { passed: bool, failures: string[] }
 * @param {Function} fetcher        - injectable for tests
 * @param {string}   sha            - expected deploy SHA
 * @param {boolean}  is_drill       - deliberately fail to prove rollback
 * @param {number}   retry_delay_ms - delay between SHA poll attempts, and between tries of a route that isn't ready
 * @param {number}   check_retries  - retries per individual check (~3 gives blip tolerance)
 */
export async function run_live_checks(
  fetcher = fetch,
  sha = DEPLOY_SHA,
  is_drill = IS_DRILL,
  retry_delay_ms = RETRY_WAIT,
  check_retries = 3,
) {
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
  if (!sha_seen) {
    failures.push(`SHA ${sha} never appeared in x-deploy-sha meta tag after ${RETRY_MAX * RETRY_WAIT / 1000}s`)
  }

  // helper: run a check with retries; push to failures on final failure
  async function checked(label, fn) {
    try {
      await with_retries(fn, check_retries)
    } catch (e) {
      failures.push(`${label}: ${e.message}`)
    }
  }

  // helper: same, but pause between tries. The new SHA on the homepage doesn't mean the other
  // routes are ready: they can answer 404 for some seconds longer. The pauses are shared, so a
  // site that is down fails after a minute, not a minute per check. No pauses if the SHA never
  // showed: that release has already failed.
  let pauses_left = sha_seen ? READY_PAUSES : 0
  async function checked_when_ready(label, fn) {
    await checked(label, async () => {
      for (;;) {
        try { return await fn() } catch (e) {
          if (pauses_left === 0) throw e
          pauses_left--
          console.log(`  ${label}: ${e.message}; trying again in ${retry_delay_ms / 1000}s`)
          await sleep(retry_delay_ms)
        }
      }
    })
  }

  // 2. Real content on /
  await checked_when_ready('/ content', async () => {
    const r = await fetcher(`${PROD_URL}/`, { signal: AbortSignal.timeout(15_000) })
    const body = await r.text()
    if (!body.includes('Rank anything')) throw new Error('missing "Rank anything"')
    if (!body.includes('rankworld'))    throw new Error('missing "rankworld"')
  })

  // 3. /create — check real content
  await checked_when_ready('/create content', async () => {
    const r = await fetcher(`${PROD_URL}/create`, { signal: AbortSignal.timeout(15_000) })
    if (r.status !== 200) throw new Error(`returned ${r.status}`)
    const body = await r.text()
    if (!body.includes('Create')) throw new Error('missing "Create"')
  })

  // 4. /browse — check real content
  await checked_when_ready('/browse content', async () => {
    const r = await fetcher(`${PROD_URL}/browse`, { signal: AbortSignal.timeout(15_000) })
    if (r.status !== 200) throw new Error(`returned ${r.status}`)
    const body = await r.text()
    if (!body.toLowerCase().includes('browse')) throw new Error('missing browse content')
  })

  // 5. /api/brackets — 200 + valid JSON + at least one bracket
  let first_bracket = null
  await checked_when_ready('/api/brackets', async () => {
    const r = await fetcher(`${PROD_URL}/api/brackets`, { signal: AbortSignal.timeout(15_000) })
    if (r.status !== 200) throw new Error(`returned ${r.status}`)
    const data = await r.json()
    if (!Array.isArray(data?.brackets)) throw new Error('response missing brackets array')
    if (data.brackets.length === 0)     throw new Error('returned empty brackets array')
    first_bracket = data.brackets[0]
  })

  // 6. One real bracket page — use share_token, verify title on page
  if (first_bracket !== null) {
    if (!first_bracket.share_token) {
      failures.push('bracket page check: first bracket has no share_token')
    } else {
      await checked_when_ready(`bracket page /b/${first_bracket.share_token}`, async () => {
        const br = await fetcher(`${PROD_URL}/b/${first_bracket.share_token}`, { signal: AbortSignal.timeout(15_000) })
        if (br.status !== 200) throw new Error(`returned ${br.status}`)
        if (first_bracket.title) {
          const body = await br.text()
          if (!body.includes(first_bracket.title)) throw new Error(`title "${first_bracket.title}" not found on page`)
        }
      })
    }
  }

  // 7. Security headers
  await checked_when_ready('security headers', async () => {
    const r = await fetcher(`${PROD_URL}/`, { signal: AbortSignal.timeout(15_000) })
    if (!r.headers.get('x-frame-options'))           throw new Error('X-Frame-Options header missing')
    if (!r.headers.get('x-content-type-options'))    throw new Error('X-Content-Type-Options header missing')
    if (!r.headers.get('strict-transport-security')) throw new Error('Strict-Transport-Security header missing')
  })

  // 8. No Turnstile test sitekey on prod
  await checked('no Turnstile test sitekey', async () => {
    const r = await fetcher(`${PROD_URL}/`, { signal: AbortSignal.timeout(15_000) })
    const body = await r.text()
    if (body.includes('1x00000000000000000000AA')) throw new Error('Turnstile TEST sitekey found on rankworld.net')
  })

  return { passed: failures.length === 0, failures }
}

// ── get canonical deployment ID ───────────────────────────────────────────────

/**
 * Returns the live canonical deployment ID from the CF Pages project endpoint.
 * Uses /pages/projects/{project} → result.canonical_deployment.id
 * This is reliable: unlike the deployments list, `canonical_deployment` reflects
 * what CF considers currently live (skipped push events don't displace it).
 */
export async function get_canonical_deployment_id(cf_fetcher = fetch_cf) {
  const project = await cf_fetcher(
    `/accounts/${CF_ACCOUNT}/pages/projects/${PROJECT}`,
  )
  const id = project?.canonical_deployment?.id
  if (!id) throw new Error('Could not read canonical_deployment.id from CF Pages project')
  return id
}

// ── rollback ──────────────────────────────────────────────────────────────────

/**
 * Rolls back to deployment_id and confirms via the project's canonical_deployment.
 * Returns { success: bool, error?: string }
 */
export async function rollback_to(deployment_id, cf_fetcher = fetch_cf, poll_delay_ms = 5_000) {
  try {
    console.log(`Rolling back to deployment ${deployment_id}...`)
    await cf_fetcher(
      `/accounts/${CF_ACCOUNT}/pages/projects/${PROJECT}/deployments/${deployment_id}/rollback`,
      { method: 'POST' },
    )
    // Confirm via canonical_deployment.id (not deployments[0])
    for (let i = 0; i < 12; i++) {
      await sleep(poll_delay_ms)
      try {
        const live_id = await get_canonical_deployment_id(cf_fetcher)
        if (live_id === deployment_id) {
          console.log(`Rollback confirmed: deployment ${deployment_id} is live`)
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

// ── open issue with retry ─────────────────────────────────────────────────────

async function open_issue_with_retry(title, body, gh_fetcher, retries = 3) {
  const [owner, repo] = (REPO ?? '').split('/')
  return with_retries(
    () => gh_fetcher(`/repos/${owner}/${repo}/issues`, {
      method: 'POST',
      body: JSON.stringify({ title, body, labels: ['release-rolled-back'] }),
    }),
    retries,
    2_000,
  )
}

// ── run_rollback (exported for tests) ────────────────────────────────────────

/**
 * Full post-deploy rollback flow: compare IDs, rollback if changed, open issue.
 * Does NOT re-run live checks (the caller / CI step already has the failures list).
 *
 * @param {object} opts
 *   prev_id        — deployment ID that was live before the deploy
 *   deploy_sha     — commit SHA of the deploy (for issue body)
 *   is_drill       — if true, prefix issue title with "DRILL: "
 *   run_id         — CI run ID for issue body link
 *   server_url     — GitHub server URL
 *   repo           — "owner/repo"
 *   cf_fetcher     — injectable CF API fetcher (for tests)
 *   gh_fetcher     — injectable GitHub API fetcher (for tests)
 *   failures       — string[] of live check failures
 *   poll_delay_ms  — delay between rollback confirmation polls
 *   sleep_fn       — injectable sleep (for tests)
 * @returns {{ rolled_back: bool, success?: bool, issue_url?: string, error?: string }}
 */
export async function run_rollback({
  prev_id = PREV_ID,
  deploy_sha = DEPLOY_SHA,
  is_drill = IS_DRILL,
  run_id = RUN_ID,
  server_url = SERVER_URL,
  repo = REPO,
  cf_fetcher = fetch_cf,
  gh_fetcher = fetch_gh,
  failures = [],
  poll_delay_ms = 5_000,
  sleep_fn = sleep,
} = {}) {
  const run_url = repo ? `${server_url}/${repo}/actions/runs/${run_id}` : `run ${run_id}`
  const sha_short = (deploy_sha ?? '').slice(0, 7) || 'unknown'
  const prefix = is_drill ? 'DRILL: ' : ''

  // Read current canonical deployment ID with 3 retries
  let current_id
  let id_error
  for (let i = 0; i < 3; i++) {
    try {
      current_id = await get_canonical_deployment_id(cf_fetcher)
      break
    } catch (e) {
      id_error = e
      if (i < 2) await sleep_fn(2_000)
    }
  }

  if (!current_id) {
    // Could not read live ID — open a loud issue, then fail
    const title = `${prefix}ROLLBACK SKIPPED — could not read current deployment`
    const body = [
      `**Commit:** ${deploy_sha}`,
      `**Run:** ${run_url}`,
      ``,
      `**Error:** could not read deployment ID — see run log for details`,
      ``,
      `**Failed checks:**`,
      ...failures.map(f => `- ${f}`),
      ``,
      `⚠️  Could not determine whether the new deployment is live. Manual intervention required.`,
    ].join('\n')

    let issue_url
    try {
      const issue = await open_issue_with_retry(title, body, gh_fetcher, 3)
      issue_url = issue.html_url
      console.error(`LOUD ISSUE OPENED: ${issue_url}`)
    } catch (ie) {
      console.error(`CRITICAL: could not read deployment ID AND could not open issue: ${ie.message}`)
      return { rolled_back: false, error: `could not read deployment ID: ${id_error?.message}; also failed to open issue: ${ie.message}` }
    }
    return { rolled_back: false, error: `could not read deployment ID: ${id_error?.message}`, issue_url }
  }

  if (current_id === prev_id) {
    console.log(`Live deployment is still ${prev_id} — deploy failed before changing prod; no rollback needed`)
    return { rolled_back: false }
  }

  // Rollback
  const rb = await rollback_to(prev_id, cf_fetcher, poll_delay_ms)

  const title = rb.success
    ? `${prefix}Release rolled back — ${sha_short}`
    : `${prefix}Rollback FAILED — ${sha_short}`

  const issue_body = [
    `**Commit:** ${deploy_sha}`,
    `**Run:** ${run_url}`,
    ``,
    `**Failed checks:**`,
    ...failures.map(f => `- ${f}`),
    ``,
    rb.success
      ? `**Rollback:** ✅ Reverted to deployment \`${prev_id}\``
      : `**Rollback:** ❌ Failed — see run log for details`,
    ``,
    rb.success
      ? `Self-merge is now disabled until Burke closes this issue (re-approval).`
      : `⚠️  Rollback failed. Manual intervention required.`,
  ].join('\n')

  let issue_url
  let issue_open_failed = false
  try {
    const issue = await open_issue_with_retry(title, issue_body, gh_fetcher, 3)
    issue_url = issue.html_url
    console.log(`Issue opened: ${issue_url}`)
  } catch (e) {
    console.error(`Could not open issue: ${e.message}`)
    issue_open_failed = true
  }

  // If rollback succeeded but we couldn't open the issue, the off switch never tripped.
  // Return success: false so the caller can exit non-zero.
  if (rb.success && issue_open_failed) {
    return { rolled_back: true, success: false, error: 'rollback succeeded but issue open failed — off switch not set' }
  }

  return { rolled_back: true, success: rb.success, issue_url }
}

// ── main ──────────────────────────────────────────────────────────────────────

// Use realpathSync so macOS /tmp → /private/tmp symlink doesn't break detection.
const _is_main_lc = (() => {
  try { return realpathSync(process.argv[1]) === realpathSync(new URL(import.meta.url).pathname) } catch { return false }
})()
if (_is_main_lc) {
  const sub = process.argv[2]

  if (sub === 'check') {
    require_env('DEPLOY_SHA')

    const { passed, failures } = await run_live_checks()

    if (passed) {
      console.log('✅ All live checks passed.')
      process.exit(0)
    }

    console.error(`\n❌ Live checks failed:\n${failures.map(f => `  - ${f}`).join('\n')}`)
    process.exit(1)

  } else if (sub === 'rollback') {
    require_env(
      'DEPLOY_SHA', 'PREV_DEPLOYMENT_ID',
      'CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID',
      'GITHUB_RUN_ID', 'GITHUB_REPOSITORY',
    )

    const failures = [`Live checks failed — see run ${RUN_ID} for details`]

    const result = await run_rollback({ failures })

    if (result.rolled_back && !result.success) {
      // Rollback succeeded but issue couldn't be opened — off switch never tripped
      console.error('Rolled back, but the issue could not be opened')
      process.exit(1)
    }

    if (!result.rolled_back && result.error) {
      // Fatal: couldn't read deployment ID and/or couldn't open issue
      console.error('FATAL: could not read deployment ID and could not open issue — see run log')
      process.exit(1)
    }

    process.exit(0)

  } else if (sub === 'current-id') {
    require_env('CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID')

    try {
      const id = await get_canonical_deployment_id()
      console.log(id)
      process.exit(0)
    } catch (e) {
      console.error(`ERROR: could not read canonical deployment ID — see log for details`)
      process.exit(1)
    }

  } else {
    console.error('Usage: node scripts/live-check.mjs <check|rollback|current-id>')
    process.exit(1)
  }
}
