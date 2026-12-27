// Pure logic for the nightly D1 backup: build a SQL dump, pick old backups to delete. No Cloudflare imports, so it runs in tests against a real SQLite.

/** The slice of the D1 API the dump uses. */
export interface Stmt {
  bind(...args: unknown[]): Stmt
  all(): Promise<{ results?: unknown[] }>
}
export interface Db {
  prepare(sql: string): Stmt
  batch(stmts: Stmt[]): Promise<{ results?: unknown[] }[]>
}

export interface Dump {
  sql: string
  bytes: number
  /** Row count per table, as dumped. */
  counts: Record<string, number>
}

const DEFAULT_MAX_BYTES = 30 * 1024 * 1024
const HEX = '0123456789abcdef'

/** SQL literal for one value. Throws on anything that can't be stored exactly. */
export function quoteValue(v: unknown): string {
  if (v === null || v === undefined) return 'NULL'
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) throw new Error(`Cannot back up non-finite number ${v}`)
    return String(v)
  }
  if (typeof v === 'bigint') return v.toString()
  if (typeof v === 'string') {
    // Newlines are written as char() calls so every statement stays on one line.
    return `'${v.replace(/'/g, "''").replace(/\r/g, "'||char(13)||'").replace(/\n/g, "'||char(10)||'")}'`
  }
  // D1 returns BLOBs as arrays of byte values; other runtimes give typed arrays.
  const bytes = Array.isArray(v) ? v : v instanceof ArrayBuffer ? new Uint8Array(v) : ArrayBuffer.isView(v) ? new Uint8Array(v.buffer, v.byteOffset, v.byteLength) : null
  if (bytes) {
    let hex = ''
    const arr = bytes as ArrayLike<number>
    for (let i = 0; i < arr.length; i++) hex += HEX[(arr[i] >> 4) & 15] + HEX[arr[i] & 15]
    return `X'${hex}'`
  }
  throw new Error(`Cannot back up value of type ${typeof v}`)
}

const ident = (name: string) => `"${name.replace(/"/g, '""')}"`

/**
 * Dump the whole database as SQL: CREATE TABLEs, then rows, then indexes/triggers/views.
 * Rows are read in one batch, which D1 runs as a single transaction, so the dump is one moment in time.
 */
export async function buildDump(db: Db, now: Date, opts: { maxBytes?: number } = {}): Promise<Dump> {
  const maxBytes = opts.maxBytes ?? DEFAULT_MAX_BYTES
  const schema = (await db.prepare(
    "SELECT type, name, sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\' AND name NOT LIKE '\\_cf\\_%' ESCAPE '\\' ORDER BY name"
  ).all()).results as { type: string; name: string; sql: string }[] | undefined
  if (!schema || schema.length === 0) throw new Error('Database has no tables: refusing to write an empty backup')

  const tables = schema.filter(s => s.type === 'table')
  const others = schema.filter(s => s.type !== 'table')
  if (tables.length === 0) throw new Error('Database has no tables: refusing to write an empty backup')

  const batches = await db.batch(tables.map(t => db.prepare(`SELECT * FROM ${ident(t.name)}`)))
  const counts: Record<string, number> = {}
  const out: string[] = []
  out.push('-- Rankworld D1 backup (SQL). Restore steps: docs/RESTORE.md')
  out.push(`-- created ${now.toISOString()}`)

  for (const t of tables) out.push(`${t.sql};`)

  let size = 0
  tables.forEach((t, i) => {
    const rows = (batches[i]?.results ?? []) as Record<string, unknown>[]
    counts[t.name] = rows.length
    for (const row of rows) {
      const cols = Object.keys(row)
      const stmt = `INSERT INTO ${ident(t.name)} (${cols.map(ident).join(',')}) VALUES (${cols.map(c => quoteValue(row[c])).join(',')});`
      size += stmt.length
      if (size > maxBytes) throw new Error(`Dump is too large (over ${maxBytes} bytes): switch to the D1 export API before it silently stops working`)
      out.push(stmt)
    }
  })

  for (const o of others) out.push(`${o.sql};`)
  out.push('-- row counts: ' + Object.entries(counts).map(([n, c]) => `${n}=${c}`).join(' '))

  const sql = out.join('\n') + '\n'
  return { sql, bytes: new TextEncoder().encode(sql).length, counts }
}

// ---------------------------------------------------------------- retention

const KEY_RE = /^backup\/(\d{4}-\d{2}-\d{2})\.sql$/

export function backupKey(d: Date): string {
  return `backup/${d.toISOString().slice(0, 10)}.sql`
}

/**
 * Backups to delete: older than `days` by the date in the key. The newest `keepMin`
 * are never deleted, so a wrong clock or a stopped cron can't empty the bucket.
 */
export function selectExpired(keys: string[], now: Date, opts: { days: number; keepMin: number }): string[] {
  const dated = keys.map(k => ({ k, m: KEY_RE.exec(k) })).filter(x => x.m).map(x => ({ k: x.k, date: x.m![1] }))
  dated.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)) // newest first
  const cutoff = new Date(now.getTime() - opts.days * 86_400_000).toISOString().slice(0, 10)
  return dated.slice(opts.keepMin).filter(x => x.date < cutoff).map(x => x.k).sort()
}

// ---------------------------------------------------------------- status (status.json in the bucket)

export interface Status {
  ok: boolean
  lastSuccessAt?: string
  lastFailureAt?: string
  lastError?: string
  key?: string
  bytes?: number
  sha256?: string
  counts?: Record<string, number>
}
