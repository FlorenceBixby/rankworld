import { describe, it, expect } from 'vitest'
import { checkRateLimit } from '@/lib/ratelimit'

const req = (ip: string) => new Request('https://x.test/', { headers: { 'CF-Connecting-IP': ip } })

describe('checkRateLimit', () => {
  it('blocks after the limit within a window', () => {
    const r = req('1.1.1.1')
    expect(checkRateLimit(r, 2, 60_000, 'a')).toBe(true)
    expect(checkRateLimit(r, 2, 60_000, 'a')).toBe(true)
    expect(checkRateLimit(r, 2, 60_000, 'a')).toBe(false)
  })
  it('keeps separate counts per scope so picks do not eat the create budget', () => {
    const r = req('2.2.2.2')
    expect(checkRateLimit(r, 1, 60_000, 'pick')).toBe(true)
    expect(checkRateLimit(r, 1, 60_000, 'pick')).toBe(false)
    expect(checkRateLimit(r, 1, 60_000)).toBe(true)
  })
  it('counts each IP separately', () => {
    expect(checkRateLimit(req('3.3.3.3'), 1, 60_000, 'b')).toBe(true)
    expect(checkRateLimit(req('4.4.4.4'), 1, 60_000, 'b')).toBe(true)
  })
})
