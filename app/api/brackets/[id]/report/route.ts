export const runtime = 'edge'

import { getOrCreateSession, sessionCookie } from '@/lib/session'
import { getRequestContext } from '@cloudflare/next-on-pages'
import { nanoid } from '@/lib/bracket'
import type { Env } from '@/lib/types'

const REASONS = ['spam', 'hate', 'harassment', 'other'] as const

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const env = getRequestContext().env as unknown as Env
  const { id } = await params

  let body: { reason: string }
  try {
    const text = await req.text()
    if (text.length > 1024) return Response.json({ error: 'Request too large' }, { status: 413 })
    body = JSON.parse(text)
  } catch {
    return Response.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  if (!REASONS.includes(body.reason as typeof REASONS[number])) {
    return Response.json({ error: 'Invalid reason' }, { status: 400 })
  }

  const { token, isNew } = await getOrCreateSession(req, env)

  // One report per session per bracket
  const existing = await env.DB.prepare(
    'SELECT id FROM reports WHERE bracket_id = ? AND session = ?'
  ).bind(id, token).first()
  if (existing) return Response.json({ ok: true, duplicate: true })

  const now = Math.floor(Date.now() / 1000)
  await env.DB.prepare(
    'INSERT INTO reports (id, bracket_id, session, reason, created_at) VALUES (?, ?, ?, ?, ?)'
  ).bind(nanoid(12), id, token, body.reason, now).run()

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
