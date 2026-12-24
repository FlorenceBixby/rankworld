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
    const r = await ensureHuman({ req: reqWith(`rw_session=sess-A; rw_verified=${v}`), secret: SECRET, token: undefined, ip: '1.1.1.1', now: NOW + 5, verify })
    expect(r).toEqual({ ok: true, viaCookie: true })
    expect(verify).not.toHaveBeenCalled()
  })
  it('asks for verification when there is no cookie and no token', async () => {
    const verify = vi.fn(async () => true)
    const r = await ensureHuman({ req: reqWith('rw_session=sess-A'), secret: SECRET, token: undefined, ip: '1.1.1.1', now: NOW, verify })
    expect(r).toEqual({ ok: false, code: 'captcha_required' })
    expect(verify).not.toHaveBeenCalled()
  })
  it('a cookie from another session does not count', async () => {
    const v = await signVerification(SECRET, 'sess-B', NOW)
    const r = await ensureHuman({ req: reqWith(`rw_session=sess-A; rw_verified=${v}`), secret: SECRET, token: undefined, ip: 'i', now: NOW, verify: async () => true })
    expect(r).toEqual({ ok: false, code: 'captcha_required' })
  })
  it('an expired cookie needs a fresh token', async () => {
    const v = await signVerification(SECRET, 'sess-A', NOW)
    const verify = vi.fn(async () => true)
    const r = await ensureHuman({ req: reqWith(`rw_session=sess-A; rw_verified=${v}`), secret: SECRET, token: 'tok', ip: 'i', now: NOW + VERIFIED_TTL_SECONDS + 5, verify })
    expect(r).toEqual({ ok: true, viaCookie: false })
    expect(verify).toHaveBeenCalledTimes(1)
  })
  it('a token that fails siteverify is refused with captcha_failed', async () => {
    const r = await ensureHuman({ req: reqWith(''), secret: SECRET, token: 'bad', ip: 'i', now: NOW, verify: async () => false })
    expect(r).toEqual({ ok: false, code: 'captcha_failed' })
  })
  it('with no secret configured (local dev) nothing is required', async () => {
    const r = await ensureHuman({ req: reqWith(''), secret: undefined, token: undefined, ip: 'i', now: NOW, verify: async () => false })
    expect(r).toEqual({ ok: true, viaCookie: false })
  })
})

describe('pick route order', () => {
  it('counts rate limits before it looks at verification, and never skips them for verified visitors', async () => {
    const { readFileSync } = await import('node:fs')
    const src = readFileSync('app/api/brackets/[id]/route.ts', 'utf8')
    const put = src.slice(src.indexOf('export async function PUT'))
    expect(put.indexOf('checkPickLimits(req)')).toBeGreaterThan(-1)
    expect(put.indexOf('checkPickLimits(req)')).toBeLessThan(put.indexOf('ensureHuman('))
    expect(put).toContain("code: human.code")
  })
})
