import { describe, it, expect, vi } from 'vitest'
import { signVerification, checkVerification, verifiedCookie, getVerifiedValue, ensureHuman, VERIFIED_TTL_SECONDS } from '@/lib/verify'

const SECRET = 'test-secret'
const NOW = 1_800_000_000
const reqWith = (cookie: string) => new Request('https://x.test/', { headers: { cookie } })

describe('signed verification cookie', () => {
  it('accepts a fresh value for the same session', async () => {
    const v = await signVerification(SECRET, 'sess-A', NOW)
    expect(await checkVerification(SECRET, 'sess-A', v, NOW + 60)).toBe(true)
  })
  it('rejects another session, a tampered value, a wrong secret and expiry', async () => {
    const v = await signVerification(SECRET, 'sess-A', NOW)
    expect(await checkVerification(SECRET, 'sess-B', v, NOW + 1)).toBe(false)
    const [exp, mac] = v.split('.')
    expect(await checkVerification(SECRET, 'sess-A', `${Number(exp) + 999999}.${mac}`, NOW + 1)).toBe(false)
    expect(await checkVerification(SECRET, 'sess-A', `${exp}.${mac.slice(0, -1)}${mac.endsWith('0') ? '1' : '0'}`, NOW + 1)).toBe(false)
    expect(await checkVerification('other', 'sess-A', v, NOW + 1)).toBe(false)
    expect(await checkVerification(SECRET, 'sess-A', v, NOW + VERIFIED_TTL_SECONDS + 1)).toBe(false)
    expect(await checkVerification(SECRET, 'sess-A', 'garbage', NOW)).toBe(false)
    expect(await checkVerification(SECRET, 'sess-A', '', NOW)).toBe(false)
  })
  it('cookie is HttpOnly, Secure, SameSite=Lax with a 24h max age', async () => {
    const c = await verifiedCookie(SECRET, 'sess-A', NOW)
    expect(c).toMatch(/^rw_verified=/)
    expect(c).toContain('HttpOnly'); expect(c).toContain('Secure'); expect(c).toContain('SameSite=Lax')
    expect(c).toContain(`Max-Age=${VERIFIED_TTL_SECONDS}`)
    expect(VERIFIED_TTL_SECONDS).toBe(86_400)
  })
  it('reads the value from a cookie header', () => {
    expect(getVerifiedValue(reqWith('a=b; rw_verified=123.abc; rw_session=zzz'))).toBe('123.abc')
    expect(getVerifiedValue(reqWith('rw_session=zzz'))).toBeNull()
  })
})

describe('ensureHuman', () => {
  it('skips siteverify when a valid cookie is present', async () => {
    const v = await signVerification(SECRET, 'sess-A', NOW)
    const verify = vi.fn(async () => true)
    const r = await ensureHuman({ req: reqWith(`rw_session=sess-A; rw_verified=${v}`), session: 'sess-A', secret: SECRET, token: undefined, ip: '1.1.1.1', now: NOW + 5, verify })
    expect(r).toEqual({ ok: true, viaCookie: true })
    expect(verify).not.toHaveBeenCalled()
  })
  it('asks for verification when there is no cookie and no token', async () => {
    const verify = vi.fn(async () => true)
    const r = await ensureHuman({ req: reqWith('rw_session=sess-A'), session: 'sess-A', secret: SECRET, token: undefined, ip: '1.1.1.1', now: NOW, verify })
    expect(r).toEqual({ ok: false, code: 'captcha_required' })
    expect(verify).not.toHaveBeenCalled()
  })
  it('a cookie from another session does not count', async () => {
    const v = await signVerification(SECRET, 'sess-B', NOW)
    const r = await ensureHuman({ req: reqWith(`rw_session=sess-A; rw_verified=${v}`), session: 'sess-A', secret: SECRET, token: undefined, ip: 'i', now: NOW, verify: async () => true })
    expect(r).toEqual({ ok: false, code: 'captcha_required' })
  })
  it('a valid cookie needs a live session', async () => {
    const v = await signVerification(SECRET, 'sess-A', NOW)
    const opts = { req: reqWith(`rw_session=sess-A; rw_verified=${v}`), session: null, secret: SECRET, ip: 'i', now: NOW + 5 }
    expect(await ensureHuman({ ...opts, token: undefined, verify: async () => true })).toEqual({ ok: false, code: 'captcha_required' })
    expect(await ensureHuman({ ...opts, token: 'tok', verify: async () => true })).toEqual({ ok: true, viaCookie: false })
  })
  it('an expired cookie needs a fresh token', async () => {
    const v = await signVerification(SECRET, 'sess-A', NOW)
    const verify = vi.fn(async () => true)
    const r = await ensureHuman({ req: reqWith(`rw_session=sess-A; rw_verified=${v}`), session: 'sess-A', secret: SECRET, token: 'tok', ip: 'i', now: NOW + VERIFIED_TTL_SECONDS + 5, verify })
    expect(r).toEqual({ ok: true, viaCookie: false })
    expect(verify).toHaveBeenCalledTimes(1)
  })
  it('a token that fails siteverify is refused with captcha_failed', async () => {
    const r = await ensureHuman({ req: reqWith(''), session: null, secret: SECRET, token: 'bad', ip: 'i', now: NOW, verify: async () => false })
    expect(r).toEqual({ ok: false, code: 'captcha_failed' })
  })
  it('with no secret configured (local dev) nothing is required', async () => {
    const r = await ensureHuman({ req: reqWith(''), session: null, secret: undefined, token: undefined, ip: 'i', now: NOW, verify: async () => false })
    expect(r).toEqual({ ok: true, viaCookie: false })
  })
})

describe('key separation', () => {
  it('the signing key is domain-separated from the raw Turnstile secret', async () => {
    const expires = NOW + 1000
    const raw = await crypto.subtle.importKey('raw', new TextEncoder().encode(SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
    const mac = [...new Uint8Array(await crypto.subtle.sign('HMAC', raw, new TextEncoder().encode(`sess-A.${expires}`)))].map(b => b.toString(16).padStart(2, '0')).join('')
    // A value MACed with the bare secret must not be accepted.
    expect(await checkVerification(SECRET, 'sess-A', `${expires}.${mac}`, NOW)).toBe(false)
    // While the real signer still round-trips.
    expect(await checkVerification(SECRET, 'sess-A', await signVerification(SECRET, 'sess-A', NOW), NOW)).toBe(true)
  })
})
