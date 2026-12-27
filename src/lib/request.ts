/** Parse a JSON request body. Null when it is not a JSON object. */
export function parseBody<T extends object>(text: string): T | null {
  try {
    const v: unknown = JSON.parse(text)
    return v && typeof v === 'object' && !Array.isArray(v) ? v as T : null
  } catch { return null }
}

const MAX_PAGE = 10_000

/** Page number from a query string; anything unusable is page 0. */
export function parsePage(raw: string | null): number {
  const n = Number.parseInt(raw ?? '0', 10)
  return Number.isFinite(n) ? Math.min(MAX_PAGE, Math.max(0, n)) : 0
}

/** One home or phone usually has a whole IPv6 /64, so group those; IPv4 is used as is. */
export function networkOf(ip: string): string {
  const addr = ip.trim().toLowerCase()
  if (!addr.includes(':') || addr.includes('.')) return addr
  const [head, tail] = addr.split('::')
  const h = head ? head.split(':') : []
  const t = tail ? tail.split(':') : []
  const full = tail === undefined ? h : [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill('0'), ...t]
  return full.slice(0, 4).map(g => g.replace(/^0+(?=.)/, '')).join(':')
}

/** Reports group IPv6 by /48, the usual size of one site; other addresses are used as is. */
function reportGroup(ip: string): string {
  const net = networkOf(ip)
  return net.includes('.') ? net : net.split(':').slice(0, 3).join(':')
}

/** Stable id for "this network reported this bracket". Keyed hash, so no address is stored. */
export async function reportId(secret: string, bracketId: string, ip: string): Promise<string> {
  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', enc.encode(`rw_report:v1:${secret}`), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(`${bracketId}|${reportGroup(ip)}`)))
  return [...mac.slice(0, 16)].map(b => b.toString(16).padStart(2, '0')).join('')
}
