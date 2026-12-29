import { verifyTurnstile } from '@/lib/turnstile'

// A visitor proves they are human once; after that a signed cookie, bound to their
// session, is trusted for 24 hours. Rate limits still apply to every pick.
export const VERIFIED_COOKIE = 'rw_verified'
export const VERIFIED_TTL_SECONDS = 24 * 60 * 60

const enc = new TextEncoder()

async function hmacKey(secret: string, usage: 'sign' | 'verify') {
  // Domain-separated so the Turnstile secret itself is never used directly as a signing key.
  return crypto.subtle.importKey('raw', enc.encode(`${VERIFIED_COOKIE}:v1:${secret}`), { name: 'HMAC', hash: 'SHA-256' }, false, [usage])
}
const toHex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('')
function fromHex(hex: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[0-9a-f]{64}$/.test(hex)) return null
  const out = new Uint8Array(32)
  for (let i = 0; i < 32; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  return out
}

export async function signVerification(secret: string, session: string, now: number): Promise<string> {
  const expires = now + VERIFIED_TTL_SECONDS
  const mac = await crypto.subtle.sign('HMAC', await hmacKey(secret, 'sign'), enc.encode(`${session}.${expires}`))
  return `${expires}.${toHex(mac)}`
}

export async function checkVerification(secret: string, session: string, value: string, now: number): Promise<boolean> {
  const m = /^(\d{1,12})\.([0-9a-f]{64})$/.exec(value)
  if (!m) return false
  const expires = Number(m[1])
  if (!(expires > now)) return false
  const mac = fromHex(m[2])
  if (!mac) return false
  return crypto.subtle.verify('HMAC', await hmacKey(secret, 'verify'), mac, enc.encode(`${session}.${expires}`))
}

export async function verifiedCookie(secret: string, session: string, now: number): Promise<string> {
  const value = await signVerification(secret, session, now)
  return `${VERIFIED_COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${VERIFIED_TTL_SECONDS}`
}

export function getVerifiedValue(req: Request): string | null {
  const match = (req.headers.get('cookie') ?? '').match(new RegExp(`(?:^|;\\s*)${VERIFIED_COOKIE}=([^;]+)`))
  return match?.[1] ?? null
}

export type HumanCheck =
  | { ok: true; viaCookie: boolean }
  | { ok: false; code: 'captcha_required' | 'captcha_failed' }

export async function ensureHuman(opts: {
  req: Request
  /** The visitor's live session. Null (none, or expired) means the check is done again. */
  session: string | null
  secret: string | undefined
  token: string | undefined
  ip: string
  now: number
  verify?: (token: string | undefined, secret: string | undefined, ip: string) => Promise<boolean>
}): Promise<HumanCheck> {
  const { req, session, secret, token, ip, now, verify = verifyTurnstile } = opts
  if (!secret) return { ok: true, viaCookie: false } // local dev: no secret, no check
  const value = getVerifiedValue(req)
  if (session && value && await checkVerification(secret, session, value, now)) return { ok: true, viaCookie: true }
  if (!token) return { ok: false, code: 'captcha_required' }
  if (!(await verify(token, secret, ip))) return { ok: false, code: 'captcha_failed' }
  return { ok: true, viaCookie: false }
}
