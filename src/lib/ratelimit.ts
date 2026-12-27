// In-memory rate limiting. Each Worker instance keeps its own counts, so limits are
// approximate and reset on a cold start. This is a speed bump against scripts, not a hard cap.
import { getSessionToken } from '@/lib/session'

type Entry = { n: number; reset: number }

const clientIp = (req: Request) =>
  req.headers.get('CF-Connecting-IP') ?? req.headers.get('x-forwarded-for') ?? 'unknown'

// ── Bracket creation: per IP ────────────────────────────────────────────────
const counts = new Map<string, Entry>()

export function checkRateLimit(req: Request, limit: number, windowMs: number): boolean {
  const ip = clientIp(req)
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

// ── Picks (PUT /api/brackets/[id]): per IP and per visitor ──────────────────
// A 64-team bracket is 63 picks. The IP limit is generous so friends on one Wi-Fi or
// mobile network don't block each other; the visitor limit stops a single script.
export const PICK_IP_LIMIT = 600
export const PICK_VISITOR_LIMIT = 120
const PICK_WINDOW_MS = 60_000
export const PICK_VISITOR_MAX_ENTRIES = 10_000
const PICK_IP_MAX_ENTRIES = 50_000
const VISITOR_KEY_MAX = 64
const PRUNE_EVERY_MS = 10_000

// Separate maps: invented cookies can fill (and evict from) the visitor map, but must
// never be able to evict or reset an IP counter.
const pickIps = new Map<string, Entry>()
const pickVisitors = new Map<string, Entry>()
let lastPrune = 0

function prune(map: Map<string, Entry>, now: number, max: number) {
  for (const [k, e] of map) if (now > e.reset) map.delete(k)
  // Still over the cap: drop the oldest entries (Map keeps insertion order).
  for (const k of map.keys()) {
    if (map.size <= max) break
    map.delete(k)
  }
}

function hit(map: Map<string, Entry>, key: string, limit: number, now: number): number {
  const entry = map.get(key)
  if (!entry || now > entry.reset) {
    map.set(key, { n: 1, reset: now + PICK_WINDOW_MS })
    return 0
  }
  if (entry.n >= limit) return Math.max(1, Math.ceil((entry.reset - now) / 1000))
  entry.n++
  return 0
}

export type PickLimit = { ok: true } | { ok: false; retryAfter: number }

export function checkPickLimits(req: Request): PickLimit {
  const now = Date.now()

  if (now - lastPrune > PRUNE_EVERY_MS || pickVisitors.size >= PICK_VISITOR_MAX_ENTRIES) {
    lastPrune = now
    prune(pickIps, now, PICK_IP_MAX_ENTRIES)
    prune(pickVisitors, now, PICK_VISITOR_MAX_ENTRIES - 1)
  }

  // The IP is counted on every request, whatever the cookie says.
  const ipRetry = hit(pickIps, clientIp(req), PICK_IP_LIMIT, now)
  if (ipRetry) return { ok: false, retryAfter: ipRetry }

  // No cookie: the IP limit alone applies. Never pool cookieless requests into one bucket.
  const token = getSessionToken(req)
  if (!token) return { ok: true }

  const visitorRetry = hit(pickVisitors, token.slice(0, VISITOR_KEY_MAX), PICK_VISITOR_LIMIT, now)
  if (visitorRetry) return { ok: false, retryAfter: visitorRetry }
  return { ok: true }
}

// ── Reports (POST /api/brackets/[id]/report): per IP ────────────────────────
export const REPORT_IP_LIMIT = 10
const reportIps = new Map<string, Entry>()

/** 0 when allowed, otherwise the seconds to wait. */
export function checkReportLimit(req: Request): number {
  const now = Date.now()
  if (reportIps.size >= PICK_VISITOR_MAX_ENTRIES) prune(reportIps, now, PICK_VISITOR_MAX_ENTRIES - 1)
  return hit(reportIps, clientIp(req), REPORT_IP_LIMIT, now)
}

export function pickLimitSizes() {
  let maxKeyLength = 0
  for (const k of pickVisitors.keys()) if (k.length > maxKeyLength) maxKeyLength = k.length
  return { ips: pickIps.size, visitors: pickVisitors.size, maxKeyLength }
}
