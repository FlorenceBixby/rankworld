// Rankworld nightly D1 backup Worker. Cron: 08:00 UTC (3 AM Central in winter, 2 AM in summer).
// Reads the database through its binding, so no API token is stored anywhere. No public endpoint.
import { buildDump, backupKey, selectExpired, type Db, type Status } from './dump'

interface R2Object { key: string; size: number }
interface R2Bucket {
  put(key: string, value: string, opts?: { httpMetadata?: { contentType: string } }): Promise<unknown>
  head(key: string): Promise<R2Object | null>
  get(key: string): Promise<{ text(): Promise<string> } | null>
  list(opts: { prefix: string; cursor?: string }): Promise<{ objects: R2Object[]; truncated: boolean; cursor?: string }>
  delete(keys: string[]): Promise<void>
}
interface Env { DB: Db; BACKUPS: R2Bucket }

const RETENTION_DAYS = 30
const KEEP_MIN = 7

async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('')
}

async function readStatus(bucket: R2Bucket): Promise<Status | null> {
  try {
    const o = await bucket.get('status.json')
    return o ? (JSON.parse(await o.text()) as Status) : null
  } catch { return null }
}

async function writeStatus(bucket: R2Bucket, s: Status) {
  await bucket.put('status.json', JSON.stringify(s, null, 2), { httpMetadata: { contentType: 'application/json' } })
}

export async function runBackup(env: Env, now: Date): Promise<Status> {
  const prev = await readStatus(env.BACKUPS)
  try {
    const dump = await buildDump(env.DB, now)
    const key = backupKey(now)
    await env.BACKUPS.put(key, dump.sql, { httpMetadata: { contentType: 'application/sql' } })
    const stored = await env.BACKUPS.head(key)
    if (!stored || stored.size !== dump.bytes) throw new Error(`Stored backup is ${stored?.size ?? 'missing'} bytes, expected ${dump.bytes}`)

    // Prune only after the new backup is verified.
    const keys: string[] = []
    let cursor: string | undefined
    do {
      const page = await env.BACKUPS.list({ prefix: 'backup/', cursor })
      keys.push(...page.objects.map(o => o.key))
      cursor = page.truncated ? page.cursor : undefined
    } while (cursor)
    const expired = selectExpired(keys, now, { days: RETENTION_DAYS, keepMin: KEEP_MIN })
    for (let i = 0; i < expired.length; i += 1000) await env.BACKUPS.delete(expired.slice(i, i + 1000))

    const status: Status = {
      ok: true, lastSuccessAt: now.toISOString(), key, bytes: dump.bytes, sha256: await sha256(dump.sql), counts: dump.counts,
    }
    await writeStatus(env.BACKUPS, status)
    console.log(JSON.stringify({ backup: 'ok', key, bytes: dump.bytes, counts: dump.counts, pruned: expired.length }))
    return status
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    const status: Status = { ...(prev ?? {}), ok: false, lastFailureAt: now.toISOString(), lastError: message.slice(0, 500) }
    try { await writeStatus(env.BACKUPS, status) } catch { /* the bucket itself may be the problem */ }
    console.error(JSON.stringify({ backup: 'FAILED', error: message }))
    throw err // fail loudly: the run shows as an error in Cloudflare
  }
}

export default {
  async scheduled(_event: unknown, env: Env): Promise<void> {
    await runBackup(env, new Date())
  },
  async fetch(): Promise<Response> {
    return new Response('Not found', { status: 404 })
  },
}
