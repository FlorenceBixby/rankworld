import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createBracket } from '@/lib/bracket'
import { checkVerification, signVerification } from '@/lib/verify'

const SECRET = 'route-test-secret'
const h = vi.hoisted(() => ({ env: {} as Record<string, unknown>, verify: vi.fn() }))
vi.mock('@cloudflare/next-on-pages', () => ({ getRequestContext: () => ({ env: h.env }) }))
vi.mock('@/lib/turnstile', () => ({ verifyTurnstile: h.verify }))

const bracket = createBracket('T', 'x', 8, ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'])
const row = { id: 'b1', owner_session: 'featured', title: 'T', category: 'x', size: 8, data: JSON.stringify(bracket), is_public: 1, share_token: 'tok', created_at: 1, updated_at: 1 }
const winner = bracket.left[0][0].top

let writes: string[] = []
function fakeDb(sessionExists: boolean) {
  return {
    prepare(sql: string) {
      return {
        bind(...a: unknown[]) {
          return {
            first: async () => sql.includes('FROM sessions') ? (sessionExists ? { token: a[0] } : null)
              : sql.includes('FROM brackets') ? row : null,
            all: async () => ({ results: [] }),
            run: async () => { writes.push(sql); return {} },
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
  writes = []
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
  it('an expired session does the check again, then gets a new verified session', async () => {
    h.env.DB = fakeDb(false) // the session row has expired
    const v = await signVerification(SECRET, 'sess-1', now())
    const cookie = `rw_session=sess-1; rw_verified=${v}`

    const asked = await call({ cookie })
    expect(asked.status).toBe(403)
    expect(((await asked.json()) as { code: string }).code).toBe('captcha_required')
    expect(asked.headers.getSetCookie()).toHaveLength(0)
    expect(writes).toEqual([])

    h.verify.mockResolvedValue(true)
    const r = await call({ cookie, token: 'tok' })
    expect(r.status).toBe(200)
    expect(h.verify).toHaveBeenCalledTimes(1)
    const session = r.headers.getSetCookie().find(c => c.startsWith('rw_session='))!.split(/[=;]/)[1]
    expect(session).not.toBe('sess-1')
    const value = verifiedCookies(r)[0].split(/[=;]/)[1]
    expect(await checkVerification(SECRET, session, value, now())).toBe(true)

    // The new session is live, so the next picks are not asked again.
    h.env.DB = fakeDb(true)
    for (let i = 0; i < 3; i++) {
      const next = await call({ cookie: `rw_session=${session}; rw_verified=${value}` })
      expect(next.status).toBe(200)
      expect(next.headers.getSetCookie()).toHaveLength(0)
    }
    expect(h.verify).toHaveBeenCalledTimes(1)
  })
  it('an expired session with a failed check gets no session and saves nothing', async () => {
    h.env.DB = fakeDb(false)
    h.verify.mockResolvedValue(false)
    const v = await signVerification(SECRET, 'sess-1', now())
    const r = await call({ cookie: `rw_session=sess-1; rw_verified=${v}`, token: 'bad' })
    expect(r.status).toBe(403)
    expect(r.headers.getSetCookie()).toHaveLength(0)
    expect(writes).toEqual([])
  })
  it('a first visit with a passed check gets a session and a verified cookie', async () => {
    h.env.DB = fakeDb(false)
    h.verify.mockResolvedValue(true)
    const r = await call({ token: 'tok' })
    expect(r.status).toBe(200)
    expect(r.headers.getSetCookie().map(c => c.split('=')[0])).toEqual(['rw_session', 'rw_verified'])
  })
  it('another visitor’s cookie does not skip the check', async () => {
    const v = await signVerification(SECRET, 'sess-OTHER', now())
    const r = await call({ cookie: `rw_session=sess-1; rw_verified=${v}` })
    expect(r.status).toBe(403)
  })
})

describe('pick route: says whether it knew the visitor, and nothing else about them', () => {
  const answer = async (known: boolean, cookie?: string) => {
    h.env.DB = fakeDb(known)
    h.verify.mockResolvedValue(true)
    const r = await call({ token: 'tok', cookie })
    expect(r.status).toBe(200)
    const body = await r.json() as Record<string, unknown>
    expect(Object.keys(body).sort()).toEqual(['bracket', 'newVisitor', 'ok'])
    return body.newVisitor
  }
  it('a known visitor is not new', async () => expect(await answer(true, 'rw_session=sess-1')).toBe(false))
  it('a visitor without a cookie is', async () => expect(await answer(false)).toBe(true))
  it('so is one whose visit has expired', async () => expect(await answer(false, 'rw_session=sess-1')).toBe(true))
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
