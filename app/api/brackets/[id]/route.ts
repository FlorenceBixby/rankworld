export const runtime = 'edge'

import { getOrCreateSession, sessionCookie } from '@/lib/session'
import { getRequestContext } from '@cloudflare/next-on-pages'
import { advanceTeam } from '@/lib/bracket'
import type { Env, BracketData, BracketRow, Team } from '@/lib/types'

const BODY_LIMIT = 32_768

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const env = getRequestContext().env as unknown as Env
  const { id } = await params

  const row = await env.DB.prepare('SELECT * FROM brackets WHERE id = ? OR share_token = ?')
    .bind(id, id)
    .first() as BracketRow | null

  if (!row) return Response.json({ error: 'Not found' }, { status: 404 })

  let data: BracketData
  try { data = JSON.parse(row.data) }
  catch { return Response.json({ error: 'Corrupt bracket data' }, { status: 500 }) }

  return Response.json({ bracket: { ...row, data } })
}

// Anyone with the bracket ID can submit picks — anonymous-first design; add owner-only
// mode when optional email auth is added (see GOALS.md).
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const env = getRequestContext().env as unknown as Env
  const { id } = await params

  const contentLength = parseInt(req.headers.get('content-length') ?? '0')
  if (contentLength > BODY_LIMIT) return Response.json({ error: 'Request too large' }, { status: 413 })

  let body: { side: string; round: number; matchIdx: number; winner: Team }
  try { body = await req.json() }
  catch { return Response.json({ error: 'Invalid JSON' }, { status: 400 }) }

  const { side, round, matchIdx, winner } = body
  if (!['left', 'right', 'finals'].includes(side)) return Response.json({ error: 'Invalid side' }, { status: 400 })
  if (typeof round !== 'number' || typeof matchIdx !== 'number') return Response.json({ error: 'Invalid round/matchIdx' }, { status: 400 })
  if (!winner?.id || !winner?.name || typeof winner.name !== 'string' || winner.name.length > 80) {
    return Response.json({ error: 'Invalid winner' }, { status: 400 })
  }

  const { token, isNew } = await getOrCreateSession(req, env)

  const row = await env.DB.prepare('SELECT * FROM brackets WHERE id = ?').bind(id).first() as BracketRow | null
  if (!row) return Response.json({ error: 'Not found' }, { status: 404 })

  let data: BracketData
  try { data = JSON.parse(row.data) }
  catch { return Response.json({ error: 'Corrupt bracket data' }, { status: 500 }) }

  const updated = advanceTeam(data, side as 'left' | 'right' | 'finals', round, matchIdx, winner)
  const now = Math.floor(Date.now() / 1000)

  await env.DB.prepare('UPDATE brackets SET data = ?, updated_at = ? WHERE id = ?')
    .bind(JSON.stringify(updated), now, id)
    .run()

  const headers = new Headers({ 'Content-Type': 'application/json' })
  if (isNew) headers.set('Set-Cookie', sessionCookie(token))

  return new Response(JSON.stringify({ ok: true, bracket: updated }), { headers })
}
