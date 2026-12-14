import type { Env } from './types'
import { nanoid } from './bracket'

const SESSION_COOKIE = 'rw_session'
const SESSION_TTL_MS = 90 * 24 * 60 * 60 * 1000 // 90 days

export function getSessionToken(req: Request): string | null {
  const cookie = req.headers.get('cookie') ?? ''
  const match = cookie.match(new RegExp(`(?:^|;\\s*)${SESSION_COOKIE}=([^;]+)`))
  return match?.[1] ?? null
}

export function sessionCookie(token: string): string {
  const expires = new Date(Date.now() + SESSION_TTL_MS).toUTCString()
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Expires=${expires}`
}

export async function getOrCreateSession(req: Request, env: Env): Promise<{ token: string; isNew: boolean }> {
  const existing = getSessionToken(req)
  const now = Math.floor(Date.now() / 1000)

  if (existing) {
    const row = await env.DB.prepare('SELECT token FROM sessions WHERE token = ? AND expires_at > ?')
      .bind(existing, now)
      .first()
    if (row) return { token: existing, isNew: false }
  }

  const token = nanoid(32)
  const expiresAt = now + Math.floor(SESSION_TTL_MS / 1000)
  await env.DB.prepare('INSERT INTO sessions (token, created_at, expires_at) VALUES (?, ?, ?)')
    .bind(token, now, expiresAt)
    .run()
  return { token, isNew: true }
}
