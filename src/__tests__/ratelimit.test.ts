import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

type M = typeof import('@/lib/ratelimit')
let checkRateLimit: M['checkRateLimit']
let checkPickLimits: M['checkPickLimits']
let pickLimitSizes: M['pickLimitSizes']
let PICK_IP_LIMIT: number
let PICK_VISITOR_LIMIT: number
let PICK_VISITOR_MAX_ENTRIES: number

const req = (ip: string, session?: string) =>
  new Request('https://x.test/', {
    headers: { 'CF-Connecting-IP': ip, ...(session ? { cookie: `rw_session=${session}` } : {}) },
  })

beforeEach(async () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-19T18:00:00Z'))
  vi.resetModules()
  const m = await import('@/lib/ratelimit')
  ;({ checkRateLimit, checkPickLimits, pickLimitSizes, PICK_IP_LIMIT, PICK_VISITOR_LIMIT, PICK_VISITOR_MAX_ENTRIES } = m)
})
afterEach(() => { vi.useRealTimers() })

describe('checkRateLimit (bracket creation)', () => {
  it('blocks after the limit within a window', () => {
    const r = req('1.1.1.1')
    expect(checkRateLimit(r, 2, 60_000)).toBe(true)
    expect(checkRateLimit(r, 2, 60_000)).toBe(true)
    expect(checkRateLimit(r, 2, 60_000)).toBe(false)
  })
  it('counts each IP separately', () => {
    expect(checkRateLimit(req('3.3.3.3'), 1, 60_000)).toBe(true)
    expect(checkRateLimit(req('4.4.4.4'), 1, 60_000)).toBe(true)
  })
})

describe('checkPickLimits', () => {
  it('limits are 600/min per IP and 120/min per visitor', () => {
    expect(PICK_IP_LIMIT).toBe(600)
    expect(PICK_VISITOR_LIMIT).toBe(120)
  })

  it('two visitors on one IP making 63 picks each all succeed', () => {
    for (let i = 0; i < 63; i++) {
      expect(checkPickLimits(req('10.0.0.1', 'visitor-a')).ok).toBe(true)
      expect(checkPickLimits(req('10.0.0.1', 'visitor-b')).ok).toBe(true)
    }
  })

  it('one visitor is stopped after 120 picks, with a Retry-After', () => {
    for (let i = 0; i < 120; i++) expect(checkPickLimits(req('10.0.0.2', 'visitor-c')).ok).toBe(true)
    const blocked = checkPickLimits(req('10.0.0.2', 'visitor-c'))
    expect(blocked.ok).toBe(false)
    if (!blocked.ok) {
      expect(blocked.retryAfter).toBeGreaterThanOrEqual(1)
      expect(blocked.retryAfter).toBeLessThanOrEqual(60)
    }
  })

  it('another visitor on the same IP is not affected when one visitor is stopped', () => {
    for (let i = 0; i < 121; i++) checkPickLimits(req('10.0.0.3', 'visitor-d'))
    expect(checkPickLimits(req('10.0.0.3', 'visitor-d')).ok).toBe(false)
    expect(checkPickLimits(req('10.0.0.3', 'visitor-e')).ok).toBe(true)
  })

  it('a script that invents a new cookie for every request is stopped after 600 from one IP', () => {
    let allowed = 0
    for (let i = 0; i < 700; i++) if (checkPickLimits(req('10.0.0.4', `invented-${i}`)).ok) allowed++
    expect(allowed).toBe(600)
  })

  it('requests with no cookie are limited by the IP only, not pooled into one visitor bucket', () => {
    let allowed = 0
    for (let i = 0; i < 700; i++) if (checkPickLimits(req('10.0.0.5')).ok) allowed++
    expect(allowed).toBe(600)
    expect(pickLimitSizes().visitors).toBe(0)
  })

  it('a visitor recovers after the window', () => {
    for (let i = 0; i < 121; i++) checkPickLimits(req('10.0.0.6', 'visitor-f'))
    expect(checkPickLimits(req('10.0.0.6', 'visitor-f')).ok).toBe(false)
    vi.advanceTimersByTime(60_001)
    expect(checkPickLimits(req('10.0.0.6', 'visitor-f')).ok).toBe(true)
  })

  it('an IP recovers after the window', () => {
    for (let i = 0; i < 601; i++) checkPickLimits(req('10.0.0.7', `inv-${i}`))
    expect(checkPickLimits(req('10.0.0.7', 'inv-x')).ok).toBe(false)
    vi.advanceTimersByTime(60_001)
    expect(checkPickLimits(req('10.0.0.7', 'inv-y')).ok).toBe(true)
  })

  it('the bracket-creation limit is unaffected by pick limits', () => {
    for (let i = 0; i < 700; i++) checkPickLimits(req('10.0.0.8', 'visitor-g'))
    expect(checkPickLimits(req('10.0.0.8', 'visitor-g')).ok).toBe(false)
    for (let i = 0; i < 10; i++) expect(checkRateLimit(req('10.0.0.8'), 10, 60_000)).toBe(true)
    expect(checkRateLimit(req('10.0.0.8'), 10, 60_000)).toBe(false)
  })

  it('invented cookies cannot grow the visitor map without bound', () => {
    for (let i = 0; i < PICK_VISITOR_MAX_ENTRIES + 500; i++) {
      checkPickLimits(req(`20.0.${(i >> 8) & 255}.${i & 255}`, `bulk-${i}`))
    }
    expect(pickLimitSizes().visitors).toBeLessThanOrEqual(PICK_VISITOR_MAX_ENTRIES)
  })

  it('expired entries are dropped', () => {
    for (let i = 0; i < 50; i++) checkPickLimits(req(`30.0.0.${i}`, `old-${i}`))
    expect(pickLimitSizes().visitors).toBeGreaterThanOrEqual(50)
    vi.advanceTimersByTime(120_000)
    for (let i = 0; i < PICK_VISITOR_MAX_ENTRIES + 1; i++) checkPickLimits(req('31.0.0.1', `new-${i}`))
    expect(pickLimitSizes().visitors).toBeLessThanOrEqual(PICK_VISITOR_MAX_ENTRIES)
  })

  it('a huge cookie value does not become a huge map key', () => {
    const big = 'x'.repeat(4000)
    checkPickLimits(req('40.0.0.1', big))
    checkPickLimits(req('40.0.0.1', big))
    expect(pickLimitSizes().maxKeyLength).toBeLessThanOrEqual(80)
  })

  it('evicting visitor entries never resets an IP counter', () => {
    for (let i = 0; i < 600; i++) checkPickLimits(req('50.0.0.1', `a-${i}`))
    expect(checkPickLimits(req('50.0.0.1', 'a-final')).ok).toBe(false)
    for (let i = 0; i < PICK_VISITOR_MAX_ENTRIES + 100; i++) checkPickLimits(req('50.0.0.1', `flood-${i}`))
    expect(checkPickLimits(req('50.0.0.1', 'after-flood')).ok).toBe(false)
  })
})
