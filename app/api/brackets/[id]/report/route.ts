export const runtime = 'edge'

import { getOrCreateSession, getSessionToken, sessionCookie } from '@/lib/session'
import { getRequestContext } from '@cloudflare/next-on-pages'
import { checkReportLimit } from '@/lib/ratelimit'
import { parseBody, reportId } from '@/lib/request'
import type { Env } from '@/lib/types'

const REASONS = ['spam', 'hate', 'harassment', 'other'] as const

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const wait = checkReportLimit(req)
  if (wait) {
    return Response.json({ error: 'Too many requests', retryAfter: wait }, { status: 429, headers: { 'Retry-After': String(wait) } })
  }

  const env = getRequestContext().env as unknown as Env
  const { id } = await params

  const text = await req.text()
  if (text.length > 1024) return Response.json({ error: 'Request too large' }, { status: 413 })
  const body = parseBody<{ reason: string }>(text)
  if (!body) return Response.json({ error: 'Invalid JSON' }, { status: 400 })

  if (!REASONS.includes(body.reason as typeof REASONS[number])) {
    return Response.json({ error: 'Invalid reason' }, { status: 400 })
  }

  const bracket = await env.DB.prepare('SELECT id FROM brackets WHERE id = ?').bind(id).first()
  if (!bracket) return Response.json({ error: 'Not found' }, { status: 404 })

  // One report per bracket from the same visitor or network.
  const ip = req.headers.get('CF-Connecting-IP') ?? req.headers.get('X-Forwarded-For') ?? 'unknown'
  const key = await reportId(env.TURNSTILE_SECRET_KEY ?? 'dev', id, ip)
  const existing = await env.DB.prepare(
    'SELECT id FROM reports WHERE bracket_id = ? AND (id = ? OR session = ?)'
  ).bind(id, key, getSessionToken(req) ?? '').first()
  if (existing) return Response.json({ ok: true, duplicate: true })

  const { token, isNew } = await getOrCreateSession(req, env)
  const now = Math.floor(Date.now() / 1000)
  await env.DB.prepare(
    'INSERT OR IGNORE INTO reports (id, bracket_id, session, reason, created_at) VALUES (?, ?, ?, ?, ?)'
  ).bind(key, id, token, body.reason, now).run()

  // Auto-hide if 5+ reports
  const { count } = await env.DB.prepare(
    'SELECT COUNT(*) as count FROM reports WHERE bracket_id = ?'
  ).bind(id).first() as { count: number }
  if (count >= 5) {
    await env.DB.prepare('UPDATE brackets SET is_public = 0 WHERE id = ?').bind(id).run()
  }

  const headers = new Headers({ 'Content-Type': 'application/json' })
  if (isNew) headers.set('Set-Cookie', sessionCookie(token))
  return new Response(JSON.stringify({ ok: true }), { headers })
}
