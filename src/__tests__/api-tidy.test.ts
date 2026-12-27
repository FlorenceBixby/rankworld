import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'
import { networkOf, parseBody, parsePage, reportId } from '@/lib/request'

// node:sqlite, loaded at runtime (same reason as backup.test.ts).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const { DatabaseSync } = (process as any).getBuiltinModule('node:sqlite')
const h = vi.hoisted(() => ({ env: {} as Record<string, unknown> }))
vi.mock('@cloudflare/next-on-pages', () => ({ getRequestContext: () => ({ env: h.env }) }))
vi.mock('@/lib/turnstile', () => ({ verifyTurnstile: async () => true }))

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let db: any
const d1 = () => ({
  prepare: (sql: string) => {
    const run = (args: unknown[]) => ({
      first: async () => db.prepare(sql).get(...args) ?? null,
      all: async () => ({ results: db.prepare(sql).all(...args) }),
      run: async () => db.prepare(sql).run(...args),
    })
    return { ...run([]), bind: (...args: unknown[]) => run(args) }
  },
})
const count = (table: string) => db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n
const isPublic = () => db.prepare("SELECT is_public FROM brackets WHERE id = 'Rb1TDeUkefvI'").get().is_public

type Ctx = { params: Promise<{ id: string }> }
let brackets: { GET: (r: Request) => Promise<Response>; POST: (r: Request) => Promise<Response> }
let bracket: { GET: (r: Request, c: Ctx) => Promise<Response>; PUT: (r: Request, c: Ctx) => Promise<Response> }
let report: { POST: (r: Request, c: Ctx) => Promise<Response> }
const ID = 'Rb1TDeUkefvI'
const ctx = (id = ID): Ctx => ({ params: Promise.resolve({ id }) })
const send = (body: string, ip = '1.1.1.1', cookie?: string) => new Request('https://x.test/', {
  method: 'POST', body, headers: { 'CF-Connecting-IP': ip, ...(cookie ? { cookie } : {}) },
})
const reason = JSON.stringify({ reason: 'other' })

beforeEach(async () => {
  vi.resetModules()
  db = new DatabaseSync(':memory:')
  for (const f of ['0001_init', '0002_votes', '0003_reports', '0004_featured_brackets']) {
    db.exec(readFileSync(join(process.cwd(), 'migrations', `${f}.sql`), 'utf8'))
  }
  h.env.DB = d1()
  h.env.TURNSTILE_SECRET_KEY = 'test'
  brackets = await import('../../app/api/brackets/route')
  bracket = await import('../../app/api/brackets/[id]/route')
  report = await import('../../app/api/brackets/[id]/report/route')
})

describe('GET /api/brackets/[id]', () => {
  it('returns exactly the documented fields', async () => {
    for (const key of [ID, 'PvUjXbGw4l']) {
      const { bracket: b } = await (await bracket.GET(new Request('https://x.test/'), ctx(key))).json() as { bracket: Record<string, unknown> }
      expect(Object.keys(b).sort()).toEqual(['category', 'created_at', 'data', 'id', 'is_public', 'share_token', 'size', 'title', 'updated_at'])
      expect(b.id).toBe(ID)
    }
  })
})

describe('request bodies and query strings', () => {
  it.each(['null', '[]', '1', '"x"', 'true', '{', ''])('body %s is a 400 on every route', async text => {
    expect((await brackets.POST(send(text))).status).toBe(400)
    expect((await bracket.PUT(send(text), ctx())).status).toBe(400)
    expect((await report.POST(send(text), ctx())).status).toBe(400)
  })
  it.each(['abc', '', '-3', '1e999', '99999999999999999999999', 'NaN'])('?page=%s lists brackets', async p => {
    const r = await brackets.GET(new Request(`https://x.test/api/brackets?page=${p}`))
    expect(r.status).toBe(200)
  })
  it('parsePage keeps ordinary pages', () => {
    expect([null, '0', '2', '-1', 'x'].map(parsePage)).toEqual([0, 0, 2, 0, 0])
  })
  it('parseBody returns objects only', () => {
    expect(parseBody('{"a":1}')).toEqual({ a: 1 })
    expect(parseBody('[1]')).toBeNull()
  })
})

describe('POST /api/brackets category', () => {
  const make = (extra: object) => brackets.POST(send(JSON.stringify({
    title: 'Letters', size: 8, items: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'], turnstileToken: 't', ...extra,
  })))
  it('accepts a listed category, or none', async () => {
    expect((await make({ category: 'Food' })).status).toBe(201)
    expect((await make({})).status).toBe(201)
  })
  it.each([['Nope'], [5], [null], [{ a: 1 }], ['x'.repeat(500)]])('refuses %j', async category => {
    expect((await make({ category })).status).toBe(400)
  })
})

describe('POST /api/brackets/[id]/report', () => {
  it('records one report per network for a bracket, however often it is sent', async () => {
    const bodies = []
    for (let i = 0; i < 6; i++) bodies.push(await (await report.POST(send(reason), ctx())).json())
    expect(bodies[0]).toEqual({ ok: true })
    expect(bodies[5]).toEqual({ ok: true, duplicate: true })
    expect(count('reports')).toBe(1)
    expect(count('sessions')).toBe(1)
    expect(isPublic()).toBe(1)
  })
  it('records one report per visitor who changes network', async () => {
    const first = await report.POST(send(reason, '1.1.1.1'), ctx())
    const cookie = first.headers.getSetCookie()[0].split(';')[0]
    await report.POST(send(reason, '2.2.2.2', cookie), ctx())
    expect(count('reports')).toBe(1)
  })
  it('still hides a bracket after five separate reports', async () => {
    for (let i = 1; i <= 4; i++) await report.POST(send(reason, `10.0.0.${i}`), ctx())
    expect(isPublic()).toBe(1)
    await report.POST(send(reason, '10.0.0.5'), ctx())
    expect(isPublic()).toBe(0)
  })
  it('records one report per IPv6 /48 for a bracket', async () => {
    for (let i = 1; i <= 6; i++) await report.POST(send(reason, `2001:db8:1:${i}::1`), ctx())
    expect(count('reports')).toBe(1)
    expect(isPublic()).toBe(1)
    await report.POST(send(reason, '2001:db8:2:1::1'), ctx())
    expect(count('reports')).toBe(2)
  })
  it('the same network can report different brackets', async () => {
    await report.POST(send(reason), ctx())
    await report.POST(send(reason), ctx('5L6kmYfjMP8h'))
    expect(count('reports')).toBe(2)
  })
  it('answers 404 for an unknown bracket and stores nothing', async () => {
    expect((await report.POST(send(reason), ctx('nope'))).status).toBe(404)
    expect(count('reports')).toBe(0)
  })
  it('asks a busy sender to wait after ten in a minute', async () => {
    const statuses = []
    for (let i = 0; i < 11; i++) statuses.push(await report.POST(send(reason), ctx()))
    expect(statuses[9].status).toBe(200)
    expect(statuses[10].status).toBe(429)
    expect(Number(statuses[10].headers.get('Retry-After'))).toBeGreaterThan(0)
  })
  it('does not store the address', async () => {
    await report.POST(send(reason, '203.0.113.7'), ctx())
    expect(JSON.stringify(db.prepare('SELECT * FROM reports').all())).not.toContain('203.0.113.7')
  })
})

describe('networkOf and reportId', () => {
  it('groups IPv6 by /64 however it is written, and keeps IPv4 whole', () => {
    expect(networkOf('2001:db8:0:1:aaaa::1')).toBe(networkOf('2001:0DB8:0000:0001:ffff:1:2:3'))
    expect(networkOf('2001:db8::1')).toBe(networkOf('2001:db8:0:0:9:9:9:9'))
    expect(networkOf('2001:db8:0:1::1')).not.toBe(networkOf('2001:db8:0:2::1'))
    expect(networkOf('1.2.3.4')).toBe('1.2.3.4')
  })
  it('depends on the bracket, the network and the key', async () => {
    const base = await reportId('k', 'b', '1.1.1.1')
    expect(base).toMatch(/^[0-9a-f]{32}$/)
    expect(await reportId('k', 'b', '1.1.1.1')).toBe(base)
    expect(new Set([base, await reportId('k', 'c', '1.1.1.1'), await reportId('k', 'b', '1.1.1.2'), await reportId('z', 'b', '1.1.1.1')]).size).toBe(4)
  })
  it('reportId groups IPv6 by /48 and keeps other addresses whole', async () => {
    const id = (ip: string) => reportId('k', 'b', ip)
    expect(await id('2001:db8:1:2::1')).toBe(await id('2001:0DB8:0001:ffff:9:9:9:9'))
    expect(await id('2001:db8::1')).toBe(await id('2001:db8:0:5::1'))
    expect(await id('2001:db8:1::1')).not.toBe(await id('2001:db8:2::1'))
    expect(await id('::ffff:1.2.3.4')).not.toBe(await id('::ffff:1.2.3.5'))
  })
})
