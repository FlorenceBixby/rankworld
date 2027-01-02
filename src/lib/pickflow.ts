import type { BracketData, Team } from '@/lib/types'

export interface PickInput { side: 'left' | 'right' | 'finals'; round: number; matchIdx: number; winner: Team }

export type PickOutcome =
  /** newVisitor: the site says it didn't know who made this pick. False too when the answer doesn't say. */
  | { kind: 'saved'; bracket: BracketData | undefined; verified: true; newVisitor: boolean }
  | { kind: 'failed'; message: string; retryable: true; widget?: boolean; tokenSpent: boolean; unanswered?: true }

const NOT_SAVED = 'That pick didn’t save. Try again.'
const WIDGET_MSG = 'Verification didn’t load. Try again.'

/**
 * Sends one pick. A visitor who has not verified yet sends the widget token; after the first
 * success the server remembers them (signed cookie) and no token is sent. If the server asks
 * again (expired), fetch one fresh token and retry exactly once. Every failure returns a message.
 */
export async function sendPick(opts: {
  url: string
  pick: PickInput
  verified: boolean
  takeToken: () => Promise<string | null>
  freshToken: () => Promise<string | null>
  fetchFn: typeof fetch
}): Promise<PickOutcome> {
  const { url, pick, takeToken, freshToken, fetchFn } = opts
  let verified = opts.verified
  let token: string | null = null
  if (!verified) {
    token = await takeToken()
    if (!token) return { kind: 'failed', message: WIDGET_MSG, retryable: true, widget: true, tokenSpent: false }
  }
  // Once a widget token has been taken it is gone (single use), whatever the outcome.
  const spent = () => token !== null

  for (let attempt = 0; attempt < 2; attempt++) {
    let res: Response
    try {
      res = await fetchFn(url, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(token ? { ...pick, turnstileToken: token } : pick),
      })
    } catch {
      return { kind: 'failed', message: 'That pick didn’t save. Check your connection and try again.', retryable: true, tokenSpent: spent(), unanswered: true }
    }
    if (res.ok) {
      const data = await res.json().catch(() => ({})) as { bracket?: BracketData; newVisitor?: boolean }
      return { kind: 'saved', bracket: data.bracket, verified: true, newVisitor: data.newVisitor === true }
    }
    if (res.status === 429) {
      const wait = Math.min(60, Math.max(1, Number(res.headers.get('Retry-After')) || 10))
      return { kind: 'failed', message: `Slow down a sec. That pick didn’t save. Try again in ${wait} ${wait === 1 ? 'second' : 'seconds'}.`, retryable: true, tokenSpent: spent() }
    }
    const body = await res.json().catch(() => ({})) as { code?: string }
    if (res.status === 403 && (body.code === 'captcha_required' || body.code === 'captcha_failed') && attempt === 0) {
      verified = false
      token = await freshToken()
      if (!token) return { kind: 'failed', message: WIDGET_MSG, retryable: true, widget: true, tokenSpent: false }
      continue
    }
    return { kind: 'failed', message: NOT_SAVED, retryable: true, tokenSpent: spent() }
  }
  return { kind: 'failed', message: NOT_SAVED, retryable: true, tokenSpent: spent() }
}
