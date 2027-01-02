import { describe, it, expect, vi } from 'vitest'
import { sendPick } from '@/lib/pickflow'

const pick = { side: 'left' as const, round: 0, matchIdx: 0, winner: { id: 'a', name: 'A', seed: 1 } }
const ok = (extra = {}) => new Response(JSON.stringify({ ok: true, bracket: { id: 'b' }, ...extra }), { status: 200 })
const status = (s: number, body: unknown = {}, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status: s, headers })

describe('sendPick', () => {
  it('first pick sends the widget token; later picks send none', async () => {
    const fetchFn = vi.fn(async () => ok())
    const takeToken = vi.fn(async () => 'tok1')
    const a = await sendPick({ url: '/x', pick, verified: false, takeToken, freshToken: async () => 'n', fetchFn })
    expect(a.kind).toBe('saved'); expect((a as { verified: boolean }).verified).toBe(true)
    expect(JSON.parse((fetchFn.mock.calls[0] as unknown as [string, RequestInit])[1].body as string).turnstileToken).toBe('tok1')
    const b = await sendPick({ url: '/x', pick, verified: true, takeToken, freshToken: async () => 'n', fetchFn })
    expect(b.kind).toBe('saved')
    expect(takeToken).toHaveBeenCalledTimes(1)
    expect(JSON.parse((fetchFn.mock.calls[1] as unknown as [string, RequestInit])[1].body as string).turnstileToken).toBeUndefined()
  })
  it('passes on that the site did not know the visitor, only when the answer says so', async () => {
    const said = async (extra: object) => await sendPick({ url: '/x', pick, verified: true, takeToken: async () => 't', freshToken: async () => 'n', fetchFn: async () => ok(extra) })
    expect(await said({ newVisitor: true })).toMatchObject({ kind: 'saved', newVisitor: true })
    expect(await said({ newVisitor: false })).toMatchObject({ kind: 'saved', newVisitor: false })
    expect(await said({})).toMatchObject({ kind: 'saved', bracket: { id: 'b' }, newVisitor: false }) // another version of the site
  })
  it('three picks in a row use one verification', async () => {
    const fetchFn = vi.fn(async () => ok())
    const takeToken = vi.fn(async () => 'tok')
    let verified = false
    for (let i = 0; i < 3; i++) {
      const r = await sendPick({ url: '/x', pick, verified, takeToken, freshToken: async () => 'n', fetchFn })
      expect(r.kind).toBe('saved')
      verified = (r as { verified: boolean }).verified
    }
    expect(takeToken).toHaveBeenCalledTimes(1)
  })
  it('when the verification expires it gets a fresh token and retries once', async () => {
    const fetchFn = vi.fn()
      .mockResolvedValueOnce(status(403, { code: 'captcha_required' }))
      .mockResolvedValueOnce(ok())
    const freshToken = vi.fn(async () => 'fresh')
    const r = await sendPick({ url: '/x', pick, verified: true, takeToken: async () => 't', freshToken, fetchFn })
    expect(r.kind).toBe('saved')
    expect(freshToken).toHaveBeenCalledTimes(1)
    expect(fetchFn).toHaveBeenCalledTimes(2)
  })
  it('never retries more than once, and says the pick did not save', async () => {
    const fetchFn = vi.fn(async () => status(403, { code: 'captcha_failed' }))
    const r = await sendPick({ url: '/x', pick, verified: true, takeToken: async () => 't', freshToken: async () => 'f', fetchFn })
    expect(fetchFn).toHaveBeenCalledTimes(2)
    expect(r).toMatchObject({ kind: 'failed', retryable: true })
    expect((r as { message: string }).message).toMatch(/didn.t save/i)
  })
  it('reports a widget that never produced a token', async () => {
    const fetchFn = vi.fn()
    const r = await sendPick({ url: '/x', pick, verified: false, takeToken: async () => null, freshToken: async () => null, fetchFn })
    expect(fetchFn).not.toHaveBeenCalled()
    expect(r).toMatchObject({ kind: 'failed', retryable: true, widget: true })
    expect((r as { message: string }).message).toMatch(/verification didn.t load/i)
  })
  it('429 shows the slow down message with the Retry-After seconds', async () => {
    const r = await sendPick({ url: '/x', pick, verified: true, takeToken: async () => 't', freshToken: async () => 't', fetchFn: async () => status(429, {}, { 'Retry-After': '12' }) })
    expect(r).toMatchObject({ kind: 'failed' })
    expect((r as { message: string }).message).toBe('Slow down a sec. That pick didn’t save. Try again in 12 seconds.')
  })
  it('other errors and network failures are visible, never silent', async () => {
    const a = await sendPick({ url: '/x', pick, verified: true, takeToken: async () => 't', freshToken: async () => 't', fetchFn: async () => status(500) })
    expect(a).toMatchObject({ kind: 'failed', retryable: true })
    const b = await sendPick({ url: '/x', pick, verified: true, takeToken: async () => 't', freshToken: async () => 't', fetchFn: async () => { throw new Error('offline') } })
    expect(b).toMatchObject({ kind: 'failed', retryable: true })
    expect((b as { message: string }).message).toMatch(/connection/i)
  })

  it('a failure after a token was spent asks the client for a fresh one', async () => {
    const r = await sendPick({ url: '/x', pick, verified: false, takeToken: async () => 'tok', freshToken: async () => 'n', fetchFn: async () => status(429, {}, { 'Retry-After': '3' }) })
    expect(r).toMatchObject({ kind: 'failed', tokenSpent: true })
    const v = await sendPick({ url: '/x', pick, verified: true, takeToken: async () => 'tok', freshToken: async () => 'n', fetchFn: async () => status(500) })
    expect(v).toMatchObject({ kind: 'failed', tokenSpent: false })
  })
  it('first pick refused (429), then one Try again click saves it', async () => {
    // Model of the page: a widget that yields a new token whenever it is remounted.
    let n = 0
    let held: string | null = 'tok0'
    const takeToken = async () => { const t = held; held = null; return t }
    const remount = () => { held = `tok${++n}` }
    const fetchFn = vi.fn().mockResolvedValueOnce(status(429, {}, { 'Retry-After': '1' })).mockResolvedValueOnce(ok())
    let verified = false
    const first = await sendPick({ url: '/x', pick, verified, takeToken, freshToken: async () => { remount(); return takeToken() }, fetchFn })
    expect(first.kind).toBe('failed')
    if (first.kind === 'failed' && first.tokenSpent) { verified = false; held = null; remount() } // what the page does
    const second = await sendPick({ url: '/x', pick, verified, takeToken, freshToken: async () => { remount(); return takeToken() }, fetchFn })
    expect(second.kind).toBe('saved')
    expect(JSON.parse((fetchFn.mock.calls[1] as unknown as [string, RequestInit])[1].body as string).turnstileToken).toBe('tok1')
  })
})
