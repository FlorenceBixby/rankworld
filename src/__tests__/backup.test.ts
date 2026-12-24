import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { buildDump, quoteValue, selectExpired, backupKey } from '../../workers/backup/dump'
import type { Db } from '../../workers/backup/dump'

// node:sqlite (Node 22+) gives a real SQLite to dump from and restore into. Loaded at runtime so
// the type checker and the bundler never need to resolve it.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const { DatabaseSync } = (process as any).getBuiltinModule('node:sqlite')

/** Wraps a node:sqlite database in the small slice of the D1 API the dump code uses. */
function d1Like(raw: any): Db { // eslint-disable-line @typescript-eslint/no-explicit-any
  const wrap = (sql: string, args: unknown[] = []) => ({
    sql,
    args,
    bind(...a: unknown[]) { return wrap(sql, a) },
    async all() { return { results: raw.prepare(sql).all(...args) } },
  })
  return {
    prepare: (sql: string) => wrap(sql),
    batch: async (stmts: any[]) => stmts.map(s => ({ results: raw.prepare(s.sql).all(...s.args) })), // eslint-disable-line @typescript-eslint/no-explicit-any
  }
}

function freshDb() {
  const db = new DatabaseSync(':memory:')
  const dir = join(process.cwd(), 'migrations')
  for (const f of readdirSync(dir).filter(f => /^000[1-3]_/.test(f)).sort()) {
    db.exec(readFileSync(join(dir, f), 'utf8'))
  }
  return db
}

function dumpRows(db: any) { // eslint-disable-line @typescript-eslint/no-explicit-any
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map((r: any) => r.name) // eslint-disable-line @typescript-eslint/no-explicit-any
  return Object.fromEntries(tables.map((t: string) => [t, db.prepare(`SELECT * FROM "${t}" ORDER BY 1,2,3`).all()]))
}

describe('quoteValue', () => {
  it('quotes the awkward cases', () => {
    expect(quoteValue(null)).toBe('NULL')
    expect(quoteValue(42)).toBe('42')
    expect(quoteValue(-1.5)).toBe('-1.5')
    expect(quoteValue("it's")).toBe("'it''s'")
    expect(quoteValue('a\nb')).toBe("'a'||char(10)||'b'")
    expect(quoteValue('a\r\nb')).toBe("'a'||char(13)||''||char(10)||'b'")
    expect(quoteValue("x||''||y")).toBe("'x||''''||y'") // text that looks like our own joins is left alone
    expect(quoteValue(new Uint8Array([0, 255, 16]))).toBe("X'00ff10'")
    expect(quoteValue([1, 2])).toBe("X'0102'") // D1 returns blobs as number arrays
  })
  it('refuses values it cannot store exactly', () => {
    expect(() => quoteValue(Number.NaN)).toThrow()
    expect(() => quoteValue(Infinity)).toThrow()
    expect(() => quoteValue({} as never)).toThrow()
  })
})

describe('buildDump round trip', () => {
  it('restores every table with identical rows', async () => {
    const src = freshDb()
    src.prepare('INSERT INTO sessions VALUES (?,?,?)').run('tok-1', 1, 2)
    src.prepare('INSERT INTO sessions VALUES (?,?,?)').run("tok'2", 3, 4)
    const data = JSON.stringify({ title: "Rock 'n' Roll\nline two", emoji: '🏆', quote: '"x"; DROP TABLE brackets;--' })
    src.prepare('INSERT INTO brackets VALUES (?,?,?,?,?,?,?,?,?,?)').run('b1', 'tok-1', "It's a title", '', 16, data, 1, 'share1', 10, 11)
    src.prepare('INSERT INTO votes VALUES (?,?,?,?,?,?,?)').run('b1', 'tok-1', 'left', 0, 0, 'w1', 12)
    src.prepare('INSERT INTO reports VALUES (?,?,?,?,?)').run('r1', 'b1', 'tok-1', 'other', 13)

    const dump = await buildDump(d1Like(src), new Date('2026-12-23T08:00:00Z'))
    expect(dump.counts).toEqual({ brackets: 1, reports: 1, sessions: 2, votes: 1 })

    const dst = new DatabaseSync(':memory:')
    dst.exec(dump.sql)
    expect(dumpRows(dst)).toEqual(dumpRows(src))
    // indexes came back too
    const idx = (d: any) => d.prepare("SELECT name FROM sqlite_master WHERE type='index' AND sql IS NOT NULL ORDER BY name").all() // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(idx(dst)).toEqual(idx(src))
  })

  it('handles an empty database and large row counts', async () => {
    const src = freshDb()
    const empty = await buildDump(d1Like(src), new Date())
    expect(empty.counts).toEqual({ brackets: 0, reports: 0, sessions: 0, votes: 0 })
    const ins = src.prepare('INSERT INTO sessions VALUES (?,?,?)')
    for (let i = 0; i < 2500; i++) ins.run(`t${i}`, i, i + 1)
    const big = await buildDump(d1Like(src), new Date())
    expect(big.counts.sessions).toBe(2500)
    const dst = new DatabaseSync(':memory:')
    dst.exec(big.sql)
    expect(dst.prepare('SELECT COUNT(*) AS n FROM sessions').get().n).toBe(2500)
  })

  it('skips sqlite_ and _cf_ internals but keeps d1_migrations', async () => {
    const src = freshDb()
    src.exec('CREATE TABLE _cf_KV (k TEXT PRIMARY KEY, v BLOB)')
    src.exec('CREATE TABLE d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, applied_at TEXT)')
    src.exec("INSERT INTO d1_migrations (name, applied_at) VALUES ('0001_init.sql','2026-12-15')")
    const dump = await buildDump(d1Like(src), new Date())
    expect(Object.keys(dump.counts)).not.toContain('_cf_KV')
    expect(dump.counts.d1_migrations).toBe(1)
    expect(dump.sql).not.toContain('_cf_KV')
    expect(dump.sql).not.toContain('sqlite_sequence')
  })

  it('refuses to produce a dump that is too large', async () => {
    const src = freshDb()
    src.prepare('INSERT INTO sessions VALUES (?,?,?)').run('x'.repeat(5000), 1, 2)
    await expect(buildDump(d1Like(src), new Date(), { maxBytes: 1000 })).rejects.toThrow(/too large/i)
  })
})

describe('retention', () => {
  const keys = (days: string[]) => days.map(d => backupKey(new Date(`${d}T08:00:00Z`)))
  it('names backups by UTC date', () => {
    expect(backupKey(new Date('2026-12-23T23:59:59Z'))).toBe('backup/2026-12-23.sql')
  })
  it('deletes only backups older than the window', () => {
    const k = keys(['2026-11-01', '2026-11-22', '2026-11-23', '2026-12-01', '2026-12-23'])
    const gone = selectExpired(k, new Date('2026-12-23T08:00:00Z'), { days: 30, keepMin: 1 })
    expect(gone).toEqual(['backup/2026-11-01.sql', 'backup/2026-11-22.sql'])
  })
  it('never deletes the newest few, even when all are old (clock or cron trouble)', () => {
    const k = keys(['2026-01-01', '2026-01-02', '2026-01-03', '2026-01-04'])
    const gone = selectExpired(k, new Date('2026-12-23T08:00:00Z'), { days: 30, keepMin: 3 })
    expect(gone).toEqual(['backup/2026-01-01.sql'])
  })
  it('ignores keys that are not backups', () => {
    const gone = selectExpired(['status.json', 'backup/notes.txt', 'backup/2020-01-01.sql'], new Date('2026-12-23T00:00:00Z'), { days: 30, keepMin: 0 })
    expect(gone).toEqual(['backup/2020-01-01.sql'])
  })
})
