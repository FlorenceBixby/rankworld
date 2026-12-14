export const runtime = 'edge'

import { getOrCreateSession, sessionCookie } from '@/lib/session'
import { getRequestContext } from '@cloudflare/next-on-pages'
import type { Env } from '@/lib/types'

export async function GET(req: Request) {
  const env = getRequestContext().env as unknown as Env
  const { token, isNew } = await getOrCreateSession(req, env)

  const headers = new Headers({ 'Content-Type': 'application/json' })
  if (isNew) headers.set('Set-Cookie', sessionCookie(token))

  return new Response(JSON.stringify({ ok: true }), { headers })
}
