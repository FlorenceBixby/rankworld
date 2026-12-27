export const runtime = 'edge'

import { getOrCreateSession, sessionCookie } from '@/lib/session'
import { getRequestContext } from '@cloudflare/next-on-pages'
import { advanceTeam, replayPicks } from '@/lib/bracket'
import type { Env, BracketData, BracketRow, Team } from '@/lib/types'
import { ensureHuman, verifiedCookie } from '@/lib/verify'
import { getSessionToken } from '@/lib/session'
import { checkPickLimits } from '@/lib/ratelimit'
import { parseBody } from '@/lib/request'
import { getCrowdStats } from '@/lib/crowd'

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

  // ?crowd=1: totals across visitors instead of the bracket. Other brackets are one shared copy
  // that everyone fills in together, so there is no crowd to compare with.
  if (new URL(_req.url).searchParams.get('crowd') === '1') {
    return Response.json({ crowd: row.owner_session === 'featured' ? await getCrowdStats(env.DB, row.id, data) : null })
  }

  // Featured brackets are shared starting points: each visitor sees only their own picks.
  if (row.owner_session === 'featured') {
    const token = getSessionToken(_req)
    if (token) {
      const { results } = await env.DB.prepare(
        'SELECT side, round, match_idx, winner_id FROM votes WHERE bracket_id = ? AND session = ?'
      ).bind(row.id, token).all()
      data = replayPicks(data, results ?? [])
    }
  }

  const { id: bracketId, title, category, size, is_public, share_token, created_at, updated_at } = row
  return Response.json({
    bracket: { id: bracketId, title, category, size, is_public, share_token, created_at, updated_at, data },
  })
}

// Anyone with the bracket ID can submit picks — anonymous-first design.
// One vote per session per matchup enforced via the votes table.
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  // 600 picks/min per IP (friends sharing Wi-Fi) and 120/min per visitor. A 64-team
  // bracket is 63 picks, so honest play never hits either.
  const limit = checkPickLimits(req)
  if (!limit.ok) {
    return Response.json(
      { error: 'Too many requests', retryAfter: limit.retryAfter },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfter) } }
    )
  }

  const env = getRequestContext().env as unknown as Env
  const { id } = await params

  const text = await req.text()
  if (text.length > BODY_LIMIT) return Response.json({ error: 'Request too large' }, { status: 413 })
  const body = parseBody<{ side: string; round: number; matchIdx: number; winner: Team; turnstileToken?: string }>(text)
  if (!body) return Response.json({ error: 'Invalid JSON' }, { status: 400 })

  const ip = req.headers.get('CF-Connecting-IP') ?? req.headers.get('X-Forwarded-For') ?? 'unknown'
  // Verified once per visitor session: a signed cookie then stands in for the widget token.
  const human = await ensureHuman({
    req, secret: env.TURNSTILE_SECRET_KEY, token: body.turnstileToken as string | undefined,
    ip, now: Math.floor(Date.now() / 1000),
  })
  if (!human.ok) {
    return Response.json(
      { error: human.code === 'captcha_required' ? 'Verification needed' : 'Verification failed', code: human.code },
      { status: 403 }
    )
  }

  const { side, round, matchIdx, winner } = body
  if (!['left', 'right', 'finals'].includes(side)) return Response.json({ error: 'Invalid side' }, { status: 400 })
  if (typeof round !== 'number' || typeof matchIdx !== 'number') return Response.json({ error: 'Invalid round/matchIdx' }, { status: 400 })
  if (!winner?.id || !winner?.name || typeof winner.name !== 'string' || winner.name.length > 80) {
    return Response.json({ error: 'Invalid winner' }, { status: 400 })
  }

  const { token, isNew } = await getOrCreateSession(req, env)

  // One vote per session per matchup — upsert is allowed (changing your pick)
  // but each session can only have one pick per matchup at a time
  const existing = await env.DB.prepare(
    'SELECT winner_id FROM votes WHERE bracket_id = ? AND session = ? AND side = ? AND round = ? AND match_idx = ?'
  ).bind(id, token, side, round, matchIdx).first() as { winner_id: string } | null

  const row = await env.DB.prepare('SELECT * FROM brackets WHERE id = ?').bind(id).first() as BracketRow | null
  if (!row) return Response.json({ error: 'Not found' }, { status: 404 })

  let data: BracketData
  try { data = JSON.parse(row.data) }
  catch { return Response.json({ error: 'Corrupt bracket data' }, { status: 500 }) }

  const featured = row.owner_session === 'featured'
  const base = data
  if (featured) {
    const { results } = await env.DB.prepare(
      'SELECT side, round, match_idx, winner_id FROM votes WHERE bracket_id = ? AND session = ?'
    ).bind(id, token).all()
    data = replayPicks(data, results ?? [])
  }

  let updated = advanceTeam(data, side as 'left' | 'right' | 'finals', round, matchIdx, winner)
  if (updated === data) return Response.json({ error: 'Invalid pick' }, { status: 400 })

  const now = Math.floor(Date.now() / 1000)

  // Record vote (upsert — session can change their pick)
  await env.DB.prepare(
    'INSERT INTO votes (bracket_id, session, side, round, match_idx, winner_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(bracket_id, session, side, round, match_idx) DO UPDATE SET winner_id = excluded.winner_id, created_at = excluded.created_at'
  ).bind(id, token, side, round, matchIdx, winner.id, now).run()

  if (featured) {
    // Return exactly what the next load will show (stale later picks included or cleared the same way).
    const { results } = await env.DB.prepare(
      'SELECT side, round, match_idx, winner_id FROM votes WHERE bracket_id = ? AND session = ?'
    ).bind(id, token).all()
    updated = replayPicks(base, results ?? [])
  }

  // Featured brackets stay pristine; the visitor's picks live only in votes.
  if (!featured) {
    await env.DB.prepare('UPDATE brackets SET data = ?, updated_at = ? WHERE id = ?')
      .bind(JSON.stringify(updated), now, id)
      .run()
  }

  const headers = new Headers({ 'Content-Type': 'application/json' })
  if (isNew) headers.append('Set-Cookie', sessionCookie(token))
  // Remember a fresh verification (or re-bind it to a re-issued session) for 24 hours.
  if (env.TURNSTILE_SECRET_KEY && (!human.viaCookie || isNew)) {
    headers.append('Set-Cookie', await verifiedCookie(env.TURNSTILE_SECRET_KEY, token, now))
  }

  return new Response(JSON.stringify({ ok: true, bracket: updated }), { headers })
}
