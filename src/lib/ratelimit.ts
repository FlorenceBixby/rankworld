// Simple IP-based rate limiting using CF-Connecting-IP header
// Cloudflare Workers isolates are single-tenant so this map resets per cold start;
// for production, replace with a D1 or KV counter.

const counts = new Map<string, { n: number; reset: number }>()

export function checkRateLimit(req: Request, limit: number, windowMs: number, scope = ''): boolean {
  const ip = (req.headers.get('CF-Connecting-IP') ?? req.headers.get('x-forwarded-for') ?? 'unknown') + (scope ? `|${scope}` : '')
  const now = Date.now()
  const entry = counts.get(ip)

  if (!entry || now > entry.reset) {
    counts.set(ip, { n: 1, reset: now + windowMs })
    return true
  }
  if (entry.n >= limit) return false
  entry.n++
  return true
}
