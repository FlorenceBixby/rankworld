import { describe, it, expect, vi } from 'vitest'
import {
  run_live_checks,
  rollback_to,
  get_canonical_deployment_id,
  run_rollback,
} from '../../scripts/live-check.mjs'

// ── helpers ───────────────────────────────────────────────────────────────────

const GOOD_HEADERS = {
  'x-frame-options': 'DENY',
  'x-content-type-options': 'nosniff',
  'strict-transport-security': 'max-age=63072000',
}

function make_response(status: number, body: string, headers: Record<string, string> = {}) {
  const h = new Headers(headers)
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => body,
    json: async () => JSON.parse(body),
    headers: h,
  } as unknown as Response
}

const SHA = 'abc1234567890abc1234567890abc1234567890ab'
/** Every page carries the version that rendered it. */
const TAG = `<meta name="x-deploy-sha" content="${SHA}"/>`

function good_home(sha = SHA) {
  return make_response(200,
    `<html><head><meta name="x-deploy-sha" content="${sha}"/></head>` +
    `<body>Rank anything, rankworld</body></html>`,
    GOOD_HEADERS,
  )
}

function good_api() {
  return make_response(200,
    JSON.stringify({ brackets: [{ id: 'test-id', share_token: 'tok123', title: 'Test Bracket' }] }))
}

function good_bracket() {
  return make_response(200, TAG + '<html><body>Test Bracket page content</body></html>')
}

/** Fetcher that returns good responses for all URLs. */
function good_fetcher() {
  return vi.fn(async (url: string) => {
    if (url.includes('/api/brackets')) return good_api()
    if (url.includes('/b/tok123')) return good_bracket()
    if (url.includes('/create')) return make_response(200, TAG + '<html>Create a Tournament</html>', GOOD_HEADERS)
    if (url.includes('/browse')) return make_response(200, TAG + '<html>Browse Brackets</html>', GOOD_HEADERS)
    return good_home()
  })
}

const FAST = 0  // zero retry delay for unit tests

// ── run_live_checks ───────────────────────────────────────────────────────────

describe('run_live_checks', () => {
  it('passes when all checks succeed', async () => {
    const { passed, failures } = await run_live_checks(good_fetcher() as any, SHA, false, FAST, 1)
    expect(passed).toBe(true)
    expect(failures).toHaveLength(0)
  })

  it('fails when SHA tag is absent', async () => {
    const fetcher = vi.fn(async (url: string) => {
      if (url.includes('/api/brackets')) return good_api()
      if (url.includes('/b/')) return good_bracket()
      if (url.includes('/create')) return make_response(200, TAG + 'Create something', GOOD_HEADERS)
      if (url.includes('/browse')) return make_response(200, TAG + 'browse here', GOOD_HEADERS)
      return make_response(200,
        '<html><body>Rank anything, rankworld</body></html>',
        GOOD_HEADERS,
      )
    })
    const { passed, failures } = await run_live_checks(fetcher as any, SHA, false, FAST, 1)
    expect(passed).toBe(false)
    expect(failures.some(f => f.includes('never appeared'))).toBe(true)
  })

  it('fails when "Rank anything" is absent', async () => {
    const fetcher = vi.fn(async (url: string) => {
      if (url.includes('/api/brackets')) return good_api()
      if (url.includes('/b/')) return good_bracket()
      if (url.includes('/create')) return make_response(200, TAG + 'Create something', GOOD_HEADERS)
      if (url.includes('/browse')) return make_response(200, TAG + 'browse here', GOOD_HEADERS)
      return make_response(200,
        `<meta name="x-deploy-sha" content="${SHA}"/>` +
        '<html><body>Welcome to rankworld</body></html>',
        GOOD_HEADERS,
      )
    })
    const { passed, failures } = await run_live_checks(fetcher as any, SHA, false, FAST, 1)
    expect(passed).toBe(false)
    expect(failures.some(f => f.includes('"Rank anything"'))).toBe(true)
  })

  it('fails when /api/brackets returns empty array', async () => {
    const fetcher = vi.fn(async (url: string) => {
      if (url.includes('/api/brackets')) return make_response(200, JSON.stringify({ brackets: [] }))
      if (url.includes('/b/')) return good_bracket()
      if (url.includes('/create')) return make_response(200, TAG + 'Create', GOOD_HEADERS)
      if (url.includes('/browse')) return make_response(200, TAG + 'browse', GOOD_HEADERS)
      return good_home()
    })
    const { passed, failures } = await run_live_checks(fetcher as any, SHA, false, FAST, 1)
    expect(passed).toBe(false)
    expect(failures.some(f => f.includes('empty brackets array'))).toBe(true)
  })

  it('fails when a security header is missing', async () => {
    const fetcher = vi.fn(async (url: string) => {
      if (url.includes('/api/brackets')) return good_api()
      if (url.includes('/b/')) return good_bracket()
      if (url.includes('/create')) return make_response(200, TAG + 'Create', GOOD_HEADERS)
      if (url.includes('/browse')) return make_response(200, TAG + 'browse', GOOD_HEADERS)
      return make_response(200,
        `<meta name="x-deploy-sha" content="${SHA}"/>Rank anything rankworld`,
        { 'x-frame-options': 'DENY', 'x-content-type-options': 'nosniff' },
      )
    })
    const { passed, failures } = await run_live_checks(fetcher as any, SHA, false, FAST, 1)
    expect(passed).toBe(false)
    expect(failures.some(f => f.includes('Strict-Transport-Security'))).toBe(true)
  })

  it('fails when Turnstile test sitekey is present', async () => {
    const fetcher = vi.fn(async (url: string) => {
      if (url.includes('/api/brackets')) return good_api()
      if (url.includes('/b/')) return good_bracket()
      if (url.includes('/create')) return make_response(200, TAG + 'Create', GOOD_HEADERS)
      if (url.includes('/browse')) return make_response(200, TAG + 'browse', GOOD_HEADERS)
      return make_response(200,
        `<meta name="x-deploy-sha" content="${SHA}"/>` +
        `Rank anything rankworld 1x00000000000000000000AA`,
        GOOD_HEADERS,
      )
    })
    const { passed, failures } = await run_live_checks(fetcher as any, SHA, false, FAST, 1)
    expect(passed).toBe(false)
    expect(failures.some(f => f.includes('TEST sitekey'))).toBe(true)
  })

  it('fails deliberately in drill mode', async () => {
    const { passed, failures } = await run_live_checks(good_fetcher() as any, SHA, true, FAST, 1)
    expect(passed).toBe(false)
    expect(failures.some(f => f.startsWith('DRILL:'))).toBe(true)
  })

  // item 4: single blip tolerated (check_retries=3)
  it('tolerates a single blip per check and still passes', async () => {
    let call_count = 0
    const fetcher = vi.fn(async (url: string) => {
      call_count++
      if (url.includes('/api/brackets')) return good_api()
      if (url.includes('/b/tok123')) return good_bracket()
      if (url.includes('/create')) {
        // Fail the first attempt for /create, succeed on retry
        if (call_count <= 3) throw new Error('temporary blip')
        return make_response(200, TAG + 'Create something', GOOD_HEADERS)
      }
      if (url.includes('/browse')) return make_response(200, TAG + 'browse', GOOD_HEADERS)
      return good_home()
    })
    const { passed, failures } = await run_live_checks(fetcher as any, SHA, false, FAST, 3)
    // With 3 retries the blip should be absorbed
    expect(failures.filter(f => f.includes('/create'))).toHaveLength(0)
  })

  // item 6: bracket uses share_token and verifies title
  it('uses share_token for bracket URL and checks title', async () => {
    const fetcher = vi.fn(async (url: string) => {
      if (url.includes('/api/brackets')) return good_api()
      if (url.includes('/b/tok123'))
        return make_response(200, TAG + '<html>Test Bracket</html>', GOOD_HEADERS)
      if (url.includes('/create')) return make_response(200, TAG + 'Create', GOOD_HEADERS)
      if (url.includes('/browse')) return make_response(200, TAG + 'browse', GOOD_HEADERS)
      return good_home()
    })
    const { passed, failures } = await run_live_checks(fetcher as any, SHA, false, FAST, 1)
    // Should have been called with /b/tok123
    expect(fetcher).toHaveBeenCalledWith(expect.stringContaining('/b/tok123'), expect.anything())
    expect(failures.filter(f => f.includes('tok123'))).toHaveLength(0)
  })

  it('fails when bracket has no share_token', async () => {
    const fetcher = vi.fn(async (url: string) => {
      if (url.includes('/api/brackets'))
        return make_response(200, JSON.stringify({ brackets: [{ id: 'test-id', title: 'No Token' }] }))
      if (url.includes('/create')) return make_response(200, TAG + 'Create', GOOD_HEADERS)
      if (url.includes('/browse')) return make_response(200, TAG + 'browse', GOOD_HEADERS)
      return good_home()
    })
    const { passed, failures } = await run_live_checks(fetcher as any, SHA, false, FAST, 1)
    expect(passed).toBe(false)
    expect(failures.some(f => f.includes('no share_token'))).toBe(true)
  })

  it('fails when /create is missing "Create"', async () => {
    const fetcher = vi.fn(async (url: string) => {
      if (url.includes('/api/brackets')) return good_api()
      if (url.includes('/b/tok123')) return good_bracket()
      if (url.includes('/create')) return make_response(200, TAG + '<html>Welcome!</html>', GOOD_HEADERS)
      if (url.includes('/browse')) return make_response(200, TAG + 'browse', GOOD_HEADERS)
      return good_home()
    })
    const { passed, failures } = await run_live_checks(fetcher as any, SHA, false, FAST, 1)
    expect(passed).toBe(false)
    expect(failures.some(f => f.includes('/create') && f.includes('Create'))).toBe(true)
  })

  it('fails when /browse is missing browse content', async () => {
    const fetcher = vi.fn(async (url: string) => {
      if (url.includes('/api/brackets')) return good_api()
      if (url.includes('/b/tok123')) return good_bracket()
      if (url.includes('/create')) return make_response(200, TAG + 'Create', GOOD_HEADERS)
      if (url.includes('/browse')) return make_response(200, TAG + '<html>Welcome!</html>', GOOD_HEADERS)
      return good_home()
    })
    const { passed, failures } = await run_live_checks(fetcher as any, SHA, false, FAST, 1)
    expect(passed).toBe(false)
    expect(failures.some(f => f.includes('/browse'))).toBe(true)
  })
})

describe('run_live_checks — while a deploy spreads', () => {
  const PAGES = ['/', '/create', '/browse', '/b/tok123']
  const API = '/api/brackets'
  const OLD_TAG = '<meta name="x-deploy-sha" content="old"/>'
  type Answer = 'new' | 'old' | '404' | 'broken'

  /**
   * A site where `answer(path, nth request for it, seconds since the start)` picks who answers. The
   * first request for / is always the new version, so the SHA check passes at once unless `sha_after`.
   * Runs on a fake clock; each request takes `secs` seconds.
   */
  async function release(answer: (path: string, nth: number, at: number) => Answer, { secs = 1, sha_after = 0 } = {}) {
    vi.useFakeTimers()
    const start = Date.now()
    const seen = new Map<string, number>()
    const good = good_fetcher()
    let sha_shown = false
    const fetcher = async (url: string) => {
      await new Promise(r => setTimeout(r, secs * 1000))
      const at = (Date.now() - start) / 1000
      const path = new URL(url).pathname
      if (path === '/' && !sha_shown) {
        sha_shown = at >= sha_after
        return sha_shown ? good_home() : good_home('old')
      }
      const nth = (seen.get(path) ?? 0) + 1
      seen.set(path, nth)
      const who = answer(path, nth, at)
      const ok = await good(url)
      if (who === 'new') return ok
      if (who === '404') return make_response(404, 'Not found')
      // Broken: the new version answers, with an error.
      if (who === 'broken') return make_response(500, path === API ? '{}' : TAG + 'Error', GOOD_HEADERS)
      return make_response(200, (await ok.text()).replace(TAG, OLD_TAG), GOOD_HEADERS)
    }
    try {
      const run = run_live_checks(fetcher as any, SHA)
      await vi.runAllTimersAsync()
      return { ...await run, seconds: (Date.now() - start) / 1000, seen }
    } finally { vi.useRealTimers() }
  }
  /** Repeatable random numbers from 0 to 1. */
  function random(seed: number) {
    let x = seed * 7919 + 1
    for (let i = 0; i < 5; i++) x = (x * 16807) % 2147483647
    return () => (x = (x * 16807) % 2147483647) / 2147483647
  }

  it('passes at once when everything is ready', async () => {
    const r = await release(() => 'new')
    expect(r).toMatchObject({ passed: true, failures: [] })
    expect(r.seconds).toBeLessThan(30)
  })

  it.each([...PAGES, API])('passes when %s answers 404 for the first 45 seconds', async (route) => {
    expect(await release((path, _n, at) => path === route && at < 45 ? '404' : 'new')).toMatchObject({ passed: true, failures: [] })
  })

  it.each([...PAGES, API])('fails within two minutes when %s stays broken', async (route) => {
    for (const bad of ['404', 'broken'] as const) {
      const r = await release(path => path === route ? bad : 'new')
      expect(r.passed).toBe(false)
      expect(r.failures.join()).toContain(route === '/' ? '/ content' : route)
      expect(r.seconds).toBeLessThan(120)
    }
  })

  it.each(PAGES)('fails every time when %s is broken and the old version answers some requests', async (route) => {
    for (const share of [0.2, 0.5, 0.8]) for (let seed = 0; seed < 50; seed++) {
      const rnd = random(seed)
      const r = await release(path => rnd() < share ? 'old' : path === route ? 'broken' : 'new')
      expect(r.passed, `share ${share}, seed ${seed}`).toBe(false)
    }
  })

  it('fails when the API is broken and the old version answers every other request', async () => {
    for (const first of [0, 1]) {
      const r = await release((path, nth) => path !== API ? 'new' : nth % 2 === first ? 'old' : 'broken')
      expect(r.passed).toBe(false)
      expect(r.failures.join()).toContain(API)
    }
  })

  it('the old version hides a broken API less often than with three tries where one good answer is enough', async () => {
    for (const share of [0.2, 0.5, 0.8]) {
      let hidden = 0
      for (let seed = 0; seed < 300; seed++) {
        const rnd = random(seed)
        if ((await release(path => path !== API ? 'new' : rnd() < share ? 'old' : 'broken')).passed) hidden++
      }
      expect(hidden / 300, `share ${share}`).toBeLessThan(1 - (1 - share) ** 3)
    }
  })

  it('passes a healthy release while the old version still answers half the requests', async () => {
    for (let seed = 0; seed < 100; seed++) {
      const rnd = random(seed)
      expect(await release(() => rnd() < 0.5 ? 'old' : 'new'), `seed ${seed}`).toMatchObject({ passed: true, failures: [] })
    }
  })

  it('passes a healthy release when the old version answers a page for the first four minutes', async () => {
    expect((await release((path, _n, at) => path === '/create' && at < 240 ? 'old' : 'new')).passed).toBe(true)
  })

  it('fails when a page never comes from the new version', async () => {
    const r = await release(path => path === '/create' ? 'old' : 'new')
    expect(r.failures).toEqual(['/create content: the old version is still answering'])
  })

  it('stays inside the 7-minute step when requests take 2 seconds, whenever the SHA shows', async () => {
    const answers: ((path: string, nth: number, at: number) => Answer)[] = [
      () => 'new', () => 'old', () => '404', () => 'broken',
      // The API costs most when only its last answer in a row is wrong.
      (path, nth) => path !== API ? 'old' : nth % 5 === 0 ? 'broken' : 'new',
      (path, nth) => path === API && nth > 1 ? 'new' : 'old',
    ]
    for (let sha_after = 0; sha_after <= 360; sha_after += 10) for (const answer of answers) {
      expect((await release(answer, { secs: 2, sha_after })).seconds).toBeLessThan(420)
    }
  })

  it('checks once and does not wait longer when the SHA never showed', async () => {
    const r = await release(() => '404', { sha_after: Infinity })
    expect(r.failures[0]).toContain('never appeared')
    expect(r.seen.get('/create')).toBe(1)
  })
})

// ── get_canonical_deployment_id ───────────────────────────────────────────────

describe('get_canonical_deployment_id', () => {
  // item 2: fixture shaped like real CF API — skipped entries first
  it('returns canonical_deployment.id from project endpoint, not deployments[0]', async () => {
    const cf_fetcher = vi.fn(async (path: string) => {
      if (path.includes('/deployments')) {
        // Real-world: github:push skipped deployment appears first
        return [
          { id: 'deploy-skipped-push', latest_stage: { status: 'skipped' } },
          { id: 'deploy-real-live',    latest_stage: { status: 'success' } },
        ]
      }
      // Project endpoint: canonical_deployment points to the real live one
      return {
        canonical_deployment: { id: 'deploy-real-live' },
        name: 'rankworld',
      }
    })
    const id = await get_canonical_deployment_id(cf_fetcher as any)
    expect(id).toBe('deploy-real-live')
    // Must have called the project endpoint, not the deployments list
    expect(cf_fetcher).toHaveBeenCalledWith(expect.stringContaining('/pages/projects/rankworld'))
    expect(cf_fetcher).not.toHaveBeenCalledWith(expect.stringContaining('/deployments'), expect.anything())
  })

  it('throws if canonical_deployment.id is absent', async () => {
    const cf_fetcher = vi.fn(async () => ({ name: 'rankworld' }))
    await expect(get_canonical_deployment_id(cf_fetcher as any)).rejects.toThrow('canonical_deployment')
  })
})

// ── rollback_to ───────────────────────────────────────────────────────────────

describe('rollback_to', () => {
  const TARGET_ID = 'deploy-abc123'

  it('succeeds when CF confirms via canonical_deployment that target is live', async () => {
    const cf_fetcher = vi.fn(async (path: string, opts?: unknown) => {
      if ((opts as any)?.method === 'POST') return {}
      // Project endpoint: canonical_deployment reflects the rolled-back deployment
      return { canonical_deployment: { id: TARGET_ID } }
    })
    const orig = global.fetch
    global.fetch = vi.fn(async () => ({ ok: true } as Response))
    const result = await rollback_to(TARGET_ID, cf_fetcher as any, 0)
    global.fetch = orig
    expect(result.success).toBe(true)
  })

  it('fails when CF API throws', async () => {
    const cf_fetcher = vi.fn(async () => { throw new Error('CF API down') })
    const result = await rollback_to(TARGET_ID, cf_fetcher as any, 0)
    expect(result.success).toBe(false)
    expect(result.error).toContain('CF API down')
  })

  it('fails when site does not answer after rollback', async () => {
    const cf_fetcher = vi.fn(async (path: string, opts?: unknown) => {
      if ((opts as any)?.method === 'POST') return {}
      return { canonical_deployment: { id: TARGET_ID } }
    })
    const orig = global.fetch
    global.fetch = vi.fn(async () => ({ ok: false, status: 503 } as Response))
    const result = await rollback_to(TARGET_ID, cf_fetcher as any, 0)
    global.fetch = orig
    expect(result.success).toBe(false)
    expect(result.error).toContain('not answering')
  })
})

// ── run_rollback ──────────────────────────────────────────────────────────────

describe('run_rollback', () => {
  const PREV = 'deploy-prev-id'
  const SHA_FULL = 'abc1234567890abc1234567890abc1234567890ab'

  function make_cf(canonical_id: string) {
    return vi.fn(async (path: string, opts?: unknown) => {
      if ((opts as any)?.method === 'POST') return {}   // rollback POST
      return { canonical_deployment: { id: canonical_id } }  // project GET
    })
  }

  function make_gh() {
    const calls: { title: string; body: string; labels: string[] }[] = []
    const fetcher = vi.fn(async (_path: string, opts?: unknown) => {
      const b = JSON.parse((opts as any)?.body ?? '{}')
      calls.push(b)
      return { html_url: 'https://github.com/issues/1', number: 1 }
    })
    return { fetcher, calls }
  }

  // item 1: check fails → rollback → issue with correct title/label/body
  it('opens issue with rolled-back title containing deploy_sha when rollback succeeds', async () => {
    const { fetcher: gh_fetcher, calls } = make_gh()
    // Before rollback: canonical shows new deploy (not PREV) → rollback needed
    // After rollback: canonical shows PREV → confirmed
    let call_count = 0
    const cf = vi.fn(async (path: string, opts?: unknown) => {
      call_count++
      if ((opts as any)?.method === 'POST') return {}   // rollback POST
      // First call: check current ID → different from PREV (new deploy is live)
      // Subsequent calls: canonical shows PREV (rollback confirmed)
      if (call_count === 1) return { canonical_deployment: { id: 'deploy-new-id' } }
      return { canonical_deployment: { id: PREV } }
    })
    const orig = global.fetch
    global.fetch = vi.fn(async () => ({ ok: true } as Response))

    const result = await run_rollback({
      prev_id: PREV,
      deploy_sha: SHA_FULL,
      is_drill: false,
      run_id: 'run-123',
      server_url: 'https://github.com',
      repo: 'FlorenceBixby/rankworld',
      cf_fetcher: cf as any,
      gh_fetcher: gh_fetcher as any,
      failures: ['/ content: missing "Rank anything"'],
      poll_delay_ms: 0,
      sleep_fn: async () => {},
    })

    global.fetch = orig
    expect(result.rolled_back).toBe(true)
    expect(calls.length).toBeGreaterThan(0)
    expect(calls[0].title).toMatch(/rolled back/i)
    expect(calls[0].labels).toContain('release-rolled-back')
    expect(calls[0].body).toContain(SHA_FULL)
  })

  it('opens ROLLBACK FAILED issue when rollback times out', async () => {
    const { fetcher: gh_fetcher, calls } = make_gh()
    // CF: canonical_deployment always returns a different ID → rollback never confirmed
    const cf = vi.fn(async (path: string, opts?: unknown) => {
      if ((opts as any)?.method === 'POST') return {}
      return { canonical_deployment: { id: 'some-other-id' } }
    })
    const orig = global.fetch
    global.fetch = vi.fn(async () => ({ ok: true } as Response))

    await run_rollback({
      prev_id: PREV,
      deploy_sha: SHA_FULL,
      is_drill: false,
      run_id: 'run-123',
      server_url: 'https://github.com',
      repo: 'FlorenceBixby/rankworld',
      cf_fetcher: cf as any,
      gh_fetcher: gh_fetcher as any,
      failures: ['test failure'],
      poll_delay_ms: 0,
      sleep_fn: async () => {},
    })

    global.fetch = orig
    expect(calls.length).toBeGreaterThan(0)
    expect(calls[0].title).toMatch(/FAILED/i)
    expect(calls[0].labels).toContain('release-rolled-back')
  })

  // item 3: can't read live ID → loud issue
  it('opens loud issue when CF API always fails to return canonical deployment ID', async () => {
    const { fetcher: gh_fetcher, calls } = make_gh()
    const cf = vi.fn(async () => { throw new Error('CF API down') })

    const result = await run_rollback({
      prev_id: PREV,
      deploy_sha: SHA_FULL,
      is_drill: false,
      run_id: 'run-123',
      server_url: 'https://github.com',
      repo: 'FlorenceBixby/rankworld',
      cf_fetcher: cf as any,
      gh_fetcher: gh_fetcher as any,
      failures: ['test failure'],
      poll_delay_ms: 0,
      sleep_fn: async () => {},
    })

    expect(result.rolled_back).toBe(false)
    expect(result.issue_url).toBeTruthy()
    expect(calls[0].title).toMatch(/ROLLBACK SKIPPED/i)
  })

  // item 3: gh also fails → error without issue_url
  it('returns error when both CF and GH fail', async () => {
    const cf = vi.fn(async () => { throw new Error('CF API down') })
    const gh_fetcher = vi.fn(async () => { throw new Error('GH API down') })

    const result = await run_rollback({
      prev_id: PREV,
      deploy_sha: SHA_FULL,
      is_drill: false,
      run_id: 'run-123',
      server_url: 'https://github.com',
      repo: 'FlorenceBixby/rankworld',
      cf_fetcher: cf as any,
      gh_fetcher: gh_fetcher as any,
      failures: [],
      poll_delay_ms: 0,
      sleep_fn: async () => {},
    })

    expect(result.rolled_back).toBe(false)
    expect(result.issue_url).toBeUndefined()
    expect(result.error).toContain('CF API down')
  })

  // item 4: CodeQL — CF error message must NOT appear in issue body
  it('does not include CF API error text in issue body', async () => {
    const { fetcher: gh_fetcher, calls } = make_gh()
    const errorText = 'CF API /accounts/xxx/pages/projects/rankworld failed: code 10000'
    const cf = vi.fn(async () => { throw new Error(errorText) })

    await run_rollback({
      prev_id: PREV, deploy_sha: SHA_FULL, is_drill: false,
      run_id: 'run-123', server_url: 'https://github.com', repo: 'FlorenceBixby/rankworld',
      cf_fetcher: cf as any, gh_fetcher: gh_fetcher as any,
      failures: ['test failure'], poll_delay_ms: 0, sleep_fn: async () => {},
    })

    expect(calls.length).toBeGreaterThan(0)
    expect(calls[0].body).not.toContain(errorText)
    expect(calls[0].body).not.toContain('CF API')
  })

  it('skips rollback when current ID equals prev ID (deploy failed before changing prod)', async () => {
    const { fetcher: gh_fetcher, calls } = make_gh()
    // canonical_deployment returns same ID as PREV → nothing changed
    const cf = make_cf(PREV)

    const result = await run_rollback({
      prev_id: PREV,
      deploy_sha: SHA_FULL,
      is_drill: false,
      run_id: 'run-123',
      server_url: 'https://github.com',
      repo: 'FlorenceBixby/rankworld',
      cf_fetcher: cf as any,
      gh_fetcher: gh_fetcher as any,
      failures: [],
      poll_delay_ms: 0,
      sleep_fn: async () => {},
    })

    expect(result.rolled_back).toBe(false)
    expect(calls).toHaveLength(0)  // no issue opened
  })

  // item 2: rollback succeeded but issue open fails → success: false (off switch didn't trip)
  it('returns success: false when rollback succeeded but issue open fails', async () => {
    // CF: returns new deploy first, then PREV after rollback (confirmed)
    let call_count = 0
    const cf = vi.fn(async (path: string, opts?: unknown) => {
      call_count++
      if ((opts as any)?.method === 'POST') return {}
      if (call_count === 1) return { canonical_deployment: { id: 'deploy-new-id' } }
      return { canonical_deployment: { id: PREV } }
    })
    // GH: always fails
    const gh_fetcher = vi.fn(async () => { throw new Error('GH API down') })
    const orig = global.fetch
    global.fetch = vi.fn(async () => ({ ok: true } as Response))

    const result = await run_rollback({
      prev_id: PREV,
      deploy_sha: SHA_FULL,
      is_drill: false,
      run_id: 'run-123',
      server_url: 'https://github.com',
      repo: 'FlorenceBixby/rankworld',
      cf_fetcher: cf as any,
      gh_fetcher: gh_fetcher as any,
      failures: ['live check failed'],
      poll_delay_ms: 0,
      sleep_fn: async () => {},
    })

    global.fetch = orig
    expect(result.rolled_back).toBe(true)
    expect((result as any).success).toBe(false)   // off switch didn't trip — caller should exit(1)
    expect(result.issue_url).toBeUndefined()
  })
})
