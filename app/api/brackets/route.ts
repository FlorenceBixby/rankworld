export const runtime = 'edge'

import { getOrCreateSession, sessionCookie } from '@/lib/session'
import { getRequestContext } from '@cloudflare/next-on-pages'
import { nanoid, createBracket } from '@/lib/bracket'
import type { Env, BracketSize } from '@/lib/types'
import { checkRateLimit } from '@/lib/ratelimit'
import { parseBody, parsePage } from '@/lib/request'
import { parseCategory } from '@/lib/categories'
import { moderateItems } from '@/lib/moderation'
import { verifyTurnstile } from '@/lib/turnstile'

const BODY_LIMIT = 32_768 // 32 KB

export async function GET(req: Request) {
  const env = getRequestContext().env as unknown as Env
  const url = new URL(req.url)
  const page = parsePage(url.searchParams.get('page'))
  const limit = 20

  const rows = await env.DB.prepare(
    'SELECT id, title, category, size, share_token, created_at FROM brackets WHERE is_public = 1 ORDER BY created_at DESC LIMIT ? OFFSET ?'
  ).bind(limit, page * limit).all()

  return Response.json({ brackets: rows.results, page })
}

export async function POST(req: Request) {
  if (!checkRateLimit(req, 10, 60_000)) {
    return Response.json({ error: 'Too many requests' }, { status: 429 })
  }

  const env = getRequestContext().env as unknown as Env

  const text = await req.text()
  if (text.length > BODY_LIMIT) return Response.json({ error: 'Request too large' }, { status: 413 })
  const body = parseBody<{ title?: string; category?: string; size?: number; items?: string[]; turnstileToken?: string }>(text)
  if (!body) return Response.json({ error: 'Invalid JSON' }, { status: 400 })

  const ip = req.headers.get('CF-Connecting-IP') ?? req.headers.get('X-Forwarded-For') ?? 'unknown'
  const tsOk = await verifyTurnstile(body.turnstileToken as string | undefined, env.TURNSTILE_SECRET_KEY, ip)
  if (!tsOk) return Response.json({ error: 'Captcha failed' }, { status: 403 })

  const { title, category = '', size = 16, items = [] } = body

  if (!title || typeof title !== 'string' || title.trim().length < 2 || title.length > 120) {
    return Response.json({ error: 'Title must be 2–120 characters' }, { status: 400 })
  }
  if (category !== '' && !parseCategory(category)) {
    return Response.json({ error: 'Pick a category from the list' }, { status: 400 })
  }
  const validSizes: BracketSize[] = [8, 16, 32, 64]
  if (!validSizes.includes(size as BracketSize)) {
    return Response.json({ error: 'Size must be 8, 16, 32, or 64' }, { status: 400 })
  }
  if (!Array.isArray(items) || items.length !== size) {
    return Response.json({ error: `Provide exactly ${size} items` }, { status: 400 })
  }
  if (items.some(i => typeof i !== 'string' || i.trim().length < 1 || i.length > 80)) {
    return Response.json({ error: 'Each item must be 1–80 characters' }, { status: 400 })
  }

  const mod = moderateItems([title.trim(), ...items.map(i => i.trim())])
  if (!mod.ok) return Response.json({ error: mod.reason }, { status: 422 })

  const { token, isNew } = await getOrCreateSession(req, env)
  const bracketId = nanoid(12)
  const shareToken = nanoid(10)
  const data = createBracket(title.trim(), category, size as BracketSize, items.map(i => i.trim()))
  data.id = bracketId
  const now = Math.floor(Date.now() / 1000)

  await env.DB.prepare(
    'INSERT INTO brackets (id, owner_session, title, category, size, data, is_public, share_token, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)'
  ).bind(bracketId, token, title.trim(), category, size, JSON.stringify(data), shareToken, now, now).run()

  const headers = new Headers({ 'Content-Type': 'application/json' })
  if (isNew) headers.set('Set-Cookie', sessionCookie(token))

  return new Response(JSON.stringify({ id: bracketId, shareToken }), { status: 201, headers })
}
