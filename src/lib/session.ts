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

/** The visitor's session, or null when there is none or it has expired. */
export async function getLiveSession(req: Request, env: Env): Promise<string | null> {
  const token = getSessionToken(req)
  if (!token) return null
  const row = await env.DB.prepare('SELECT token FROM sessions WHERE token = ? AND expires_at > ?')
    .bind(token, Math.floor(Date.now() / 1000))
    .first()
  return row ? token : null
}

export async function createSession(env: Env): Promise<string> {
  const now = Math.floor(Date.now() / 1000)
  const token = nanoid(32)
  const expiresAt = now + Math.floor(SESSION_TTL_MS / 1000)
  await env.DB.prepare('INSERT INTO sessions (token, created_at, expires_at) VALUES (?, ?, ?)')
    .bind(token, now, expiresAt)
    .run()
  return token
}

export async function getOrCreateSession(req: Request, env: Env): Promise<{ token: string; isNew: boolean }> {
  const existing = await getLiveSession(req, env)
  return existing ? { token: existing, isNew: false } : { token: await createSession(env), isNew: true }
}
