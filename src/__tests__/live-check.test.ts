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
  return make_response(200, '<html><body>Test Bracket page content</body></html>')
}

/** Fetcher that returns good responses for all URLs. */
function good_fetcher() {
  return vi.fn(async (url: string) => {
    if (url.includes('/api/brackets')) return good_api()
    if (url.includes('/b/tok123')) return good_bracket()
    if (url.includes('/create')) return make_response(200, '<html>Create a Tournament</html>', GOOD_HEADERS)
    if (url.includes('/browse')) return make_response(200, '<html>Browse Brackets</html>', GOOD_HEADERS)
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
      if (url.includes('/create')) return make_response(200, 'Create something', GOOD_HEADERS)
      if (url.includes('/browse')) return make_response(200, 'browse here', GOOD_HEADERS)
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
      if (url.includes('/create')) return make_response(200, 'Create something', GOOD_HEADERS)
      if (url.includes('/browse')) return make_response(200, 'browse here', GOOD_HEADERS)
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
      if (url.includes('/create')) return make_response(200, 'Create', GOOD_HEADERS)
      if (url.includes('/browse')) return make_response(200, 'browse', GOOD_HEADERS)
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
      if (url.includes('/create')) return make_response(200, 'Create', GOOD_HEADERS)
      if (url.includes('/browse')) return make_response(200, 'browse', GOOD_HEADERS)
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
      if (url.includes('/create')) return make_response(200, 'Create', GOOD_HEADERS)
      if (url.includes('/browse')) return make_response(200, 'browse', GOOD_HEADERS)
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
        return make_response(200, 'Create something', GOOD_HEADERS)
      }
      if (url.includes('/browse')) return make_response(200, 'browse', GOOD_HEADERS)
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
        return make_response(200, '<html>Test Bracket</html>', GOOD_HEADERS)
      if (url.includes('/create')) return make_response(200, 'Create', GOOD_HEADERS)
      if (url.includes('/browse')) return make_response(200, 'browse', GOOD_HEADERS)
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
      if (url.includes('/create')) return make_response(200, 'Create', GOOD_HEADERS)
      if (url.includes('/browse')) return make_response(200, 'browse', GOOD_HEADERS)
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
      if (url.includes('/create')) return make_response(200, '<html>Welcome!</html>', GOOD_HEADERS)
      if (url.includes('/browse')) return make_response(200, 'browse', GOOD_HEADERS)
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
      if (url.includes('/create')) return make_response(200, 'Create', GOOD_HEADERS)
      if (url.includes('/browse')) return make_response(200, '<html>Welcome!</html>', GOOD_HEADERS)
      return good_home()
    })
    const { passed, failures } = await run_live_checks(fetcher as any, SHA, false, FAST, 1)
    expect(passed).toBe(false)
    expect(failures.some(f => f.includes('/browse'))).toBe(true)
  })
})

describe('run_live_checks — routes that are not ready yet', () => {
  const ROUTES = ['/create', '/browse', '/api/brackets', '/b/tok123']
  /** Good site, except `bad(path, nth request for it)` answers 404 without our headers. */
  function site(bad: (path: string, nth: number) => boolean) {
    const seen = new Map<string, number>()
    const good = good_fetcher()
    const fetcher = vi.fn(async (url: string) => {
      const path = new URL(url).pathname
      const nth = (seen.get(path) ?? 0) + 1
      seen.set(path, nth)
      return bad(path, nth) ? make_response(404, 'Not found') : good(url)
    })
    return { fetcher, seen }
  }

  it.each([...ROUTES, '/'])('passes when %s answers 404 a few times, then works', async (route) => {
    // The first request for / is the SHA check.
    const from = route === '/' ? 2 : 1
    const { fetcher, seen } = site((path, nth) => path === route && nth >= from && nth < from + 6)
    expect(await run_live_checks(fetcher as any, SHA, false, FAST, 3)).toEqual({ passed: true, failures: [] })
    expect(seen.get(route)).toBeGreaterThanOrEqual(7)
  })

  it.each(ROUTES)('fails when %s stays down, after a limited number of tries', async (route) => {
    const { fetcher, seen } = site(path => path === route)
    const { passed, failures } = await run_live_checks(fetcher as any, SHA, false, FAST, 3)
    expect(passed).toBe(false)
    expect(failures).toHaveLength(1)
    expect(failures[0]).toContain(route)
    expect(failures[0]).toContain('404')
    expect(seen.get(route)).toBe(9)
  })

  it('pauses between tries, and at most a minute in all when several routes stay down', async () => {
    const wait = vi.spyOn(globalThis, 'setTimeout').mockImplementation(((fn: () => void) => { fn(); return 0 }) as any)
    try {
      const { fetcher } = site(path => path !== '/')
      const { failures } = await run_live_checks(fetcher as any, SHA, false, undefined, 3)
      expect(failures).toHaveLength(3) // /create, /browse, /api/brackets
      expect(wait.mock.calls.map(c => c[1])).toEqual(Array(6).fill(10_000))
    } finally { wait.mockRestore() }
  })

  it('does not wait longer for a release whose SHA never showed', async () => {
    const { fetcher, seen } = site(path => path !== '/')
    const { passed } = await run_live_checks(fetcher as any, 'another-sha', false, FAST, 3)
    expect(passed).toBe(false)
    expect(seen.get('/create')).toBe(3)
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
