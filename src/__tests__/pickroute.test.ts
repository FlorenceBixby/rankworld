import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createBracket } from '@/lib/bracket'
import { signVerification } from '@/lib/verify'

const SECRET = 'route-test-secret'
const h = vi.hoisted(() => ({ env: {} as Record<string, unknown>, verify: vi.fn() }))
vi.mock('@cloudflare/next-on-pages', () => ({ getRequestContext: () => ({ env: h.env }) }))
vi.mock('@/lib/turnstile', () => ({ verifyTurnstile: h.verify }))

const bracket = createBracket('T', 'x', 8, ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'])
const row = { id: 'b1', owner_session: 'featured', title: 'T', category: 'x', size: 8, data: JSON.stringify(bracket), is_public: 1, share_token: 'tok', created_at: 1, updated_at: 1 }
const winner = bracket.left[0][0].top

function fakeDb(sessionExists: boolean) {
  return {
    prepare(sql: string) {
      return {
        bind(...a: unknown[]) {
          return {
            first: async () => sql.includes('FROM sessions') ? (sessionExists ? { token: a[0] } : null)
              : sql.includes('FROM brackets') ? row : null,
            all: async () => ({ results: [] }),
            run: async () => ({}),
          }
        },
      }
    },
  }
}

let PUT: (req: Request, ctx: { params: Promise<{ id: string }> }) => Promise<Response>
const call = (opts: { cookie?: string; token?: string; ip?: string } = {}) =>
  PUT(new Request('https://x.test/api/brackets/b1', {
    method: 'PUT',
    headers: { 'content-type': 'application/json', 'CF-Connecting-IP': opts.ip ?? '9.9.9.9', ...(opts.cookie ? { cookie: opts.cookie } : {}) },
    body: JSON.stringify({ side: 'left', round: 0, matchIdx: 0, winner, ...(opts.token ? { turnstileToken: opts.token } : {}) }),
  }), { params: Promise.resolve({ id: 'b1' }) })
const verifiedCookies = (r: Response) => r.headers.getSetCookie().filter(c => c.startsWith('rw_verified='))
const now = () => Math.floor(Date.now() / 1000)

beforeEach(async () => {
  vi.resetModules()
  h.verify.mockReset()
  h.env.TURNSTILE_SECRET_KEY = SECRET
  h.env.DB = fakeDb(true)
  ;({ PUT } = await import('../../app/api/brackets/[id]/route'))
})

describe('pick route: verification cookie', () => {
  it('sets rw_verified only after a successful siteverify', async () => {
    h.verify.mockResolvedValue(true)
    const r = await call({ token: 'tok', cookie: 'rw_session=sess-1' })
    expect(r.status).toBe(200)
    expect(h.verify).toHaveBeenCalledTimes(1)
    expect(verifiedCookies(r)).toHaveLength(1)
  })
  it('sets no cookie when siteverify fails', async () => {
    h.verify.mockResolvedValue(false)
    const r = await call({ token: 'bad', cookie: 'rw_session=sess-1' })
    expect(r.status).toBe(403)
    expect(((await r.json()) as { code: string }).code).toBe('captcha_failed')
    expect(verifiedCookies(r)).toHaveLength(0)
    expect(r.headers.getSetCookie()).toHaveLength(0)
  })
  it('sets no cookie and does not call siteverify when no token and no cookie', async () => {
    const r = await call({ cookie: 'rw_session=sess-1' })
    expect(r.status).toBe(403)
    expect(((await r.json()) as { code: string }).code).toBe('captcha_required')
    expect(h.verify).not.toHaveBeenCalled()
    expect(r.headers.getSetCookie()).toHaveLength(0)
  })
  it('a valid cookie saves the pick with no siteverify and no new cookie', async () => {
    const v = await signVerification(SECRET, 'sess-1', now())
    const r = await call({ cookie: `rw_session=sess-1; rw_verified=${v}` })
    expect(r.status).toBe(200)
    expect(h.verify).not.toHaveBeenCalled()
    expect(verifiedCookies(r)).toHaveLength(0)
  })
  it('a valid cookie on a re-issued session is re-bound to the new session', async () => {
    h.env.DB = fakeDb(false) // session row expired, so a new session is issued
    const v = await signVerification(SECRET, 'sess-1', now())
    const r = await call({ cookie: `rw_session=sess-1; rw_verified=${v}` })
    expect(r.status).toBe(200)
    expect(h.verify).not.toHaveBeenCalled()
    expect(verifiedCookies(r)).toHaveLength(1)
    expect(r.headers.getSetCookie().some(c => c.startsWith('rw_session='))).toBe(true)
  })
  it('another visitor’s cookie does not skip the check', async () => {
    const v = await signVerification(SECRET, 'sess-OTHER', now())
    const r = await call({ cookie: `rw_session=sess-1; rw_verified=${v}` })
    expect(r.status).toBe(403)
  })
})

describe('pick route: rate limits still apply to verified visitors', () => {
  it('the 121st pick from one visitor in a minute is a 429 even with a valid cookie', async () => {
    const v = await signVerification(SECRET, 'sess-1', now())
    const cookie = `rw_session=sess-1; rw_verified=${v}`
    const statuses: number[] = []
    for (let i = 0; i < 121; i++) statuses.push((await call({ cookie })).status)
    expect(statuses.slice(0, 120).every(s => s !== 429)).toBe(true)
    expect(statuses[120]).toBe(429)
  })
  it('limits are checked before verification (a limited request never reaches siteverify)', async () => {
    h.verify.mockResolvedValue(true)
    for (let i = 0; i < 120; i++) await call({ token: 't', cookie: 'rw_session=sess-2' })
    h.verify.mockClear()
    const r = await call({ token: 't', cookie: 'rw_session=sess-2' })
    expect(r.status).toBe(429)
    expect(h.verify).not.toHaveBeenCalled()
  })
})
