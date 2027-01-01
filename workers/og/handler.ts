// Which picture a request gets: a bracket's own, or the site's plain one (/og.png). Drawing comes in
// as a function, so everything that decides who sees what can be tested without fonts.
import { cardOf, cardPath, type Card, type CardRow } from '../../src/lib/ogcard'
import { DRAW_LIMIT, remembered, sharedWork, type Wait } from './shared'

export interface Env {
  DB: { prepare(sql: string): { bind(...args: unknown[]): { first(): Promise<unknown> } } }
  ASSETS: { fetch(url: string): Promise<Response> }
}
export interface Deps extends Wait {
  /** PNG of the card, or null when it can't be drawn properly. */
  draw(card: Card, env: Env, wait: Wait): Promise<Uint8Array | null>
  cache: { match(key: string): Promise<Response | undefined>; put(key: string, response: Response): Promise<void> }
}

// A share token, then a version. The version only makes the address change with the picture: an old
// one still gets today's picture.
const ADDRESS = /^\/og\/([0-9A-Za-z_-]{10})\/[0-9a-f]{14}\.png$/
const LOOKUP = 'SELECT data, is_public FROM brackets WHERE share_token = ? AND length(data) <= 200000'

export const MAX_PNG_BYTES = 300 * 1024
/** Pictures one Worker instance draws in a minute. More than that get the plain one for a minute. */
export const MAX_DRAWS = 60
const DAY = 86_400
/** How long it is remembered that a card has no picture, and for how many cards. */
export const FAILED_SECONDS = 600
export const MAX_FAILED = 1000

let minute = { start: 0, drawn: 0 }
const drawings = sharedWork<Uint8Array | null>(DRAW_LIMIT)
/** Cards with no picture of their own. A drawing that broke off is not one: it is tried again. */
const failed = remembered(MAX_FAILED, FAILED_SECONDS * 1000)

function mayDraw(now: number): boolean {
  if (now - minute.start >= 60_000) minute = { start: now, drawn: 0 }
  return ++minute.drawn <= MAX_DRAWS
}

const png = (body: BodyInit | null, seconds: number) => new Response(body, {
  headers: {
    'Content-Type': 'image/png',
    'Cache-Control': `public, max-age=${seconds}`,
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'",
  },
})

/** The card's picture from the cache, or drawn now. Null when it has to be the plain one. */
async function picture(token: string, card: Card, env: Env, deps: Deps): Promise<BodyInit | null> {
  // Made here from what the picture shows, so nothing in the request can add to the cache. Not the
  // picture's public address: there, the network could hand out a hidden bracket's picture by itself.
  const key = `https://share-pictures.invalid${cardPath(token, card)}`
  const kept = await deps.cache.match(key).catch(() => undefined)
  if (kept) return kept.body

  if (failed.has(key, deps.now())) return null
  if (!drawings.running(key, deps) && !mayDraw(deps.now())) return null
  const bytes = await drawings.get(key, () => deps.draw(card, env, deps), deps)
  if (!bytes || bytes.length > MAX_PNG_BYTES) {
    failed.add(key, deps.now())
    return null
  }
  deps.waitUntil(deps.cache.put(key, png(bytes as BodyInit, 30 * DAY)).catch(() => {}))
  return bytes as BodyInit
}

export async function handle(req: Request, env: Env, deps: Deps): Promise<Response> {
  if (req.method !== 'GET' && req.method !== 'HEAD') return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } })
  const send = (body: BodyInit | null, seconds: number) => png(req.method === 'HEAD' ? null : body, seconds)

  let retry = 300
  const token = ADDRESS.exec(new URL(req.url).pathname)?.[1]
  if (token) {
    try {
      // Read every time, before the cache, so hiding a bracket also stops its picture.
      const card = cardOf(await env.DB.prepare(LOOKUP).bind(token).first() as CardRow | null)
      if (card) {
        const own = await picture(token, card, env, deps)
        if (own) return send(own, DAY)
        retry = 60
      }
    } catch (error) {
      retry = 60
      console.error('share picture failed:', error instanceof Error ? error.message : 'unknown error')
    }
  }
  const plain = await env.ASSETS.fetch('https://assets.local/og.png')
  return send(plain.body, retry)
}
