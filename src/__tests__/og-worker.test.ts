import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { createBracket } from '@/lib/bracket'
import { cardPath, cardOf } from '@/lib/ogcard'
import { handle, FAILED_SECONDS, MAX_DRAWS, MAX_FAILED, MAX_PNG_BYTES, type Deps, type Env } from '../../workers/og/handler'
import { DRAW_LIMIT, FONT_LIMIT, remembered, sharedWork } from '../../workers/og/shared'

// Who gets which picture, against a real SQLite with the real tables. The drawing itself is tested
// in workers/og (its own packages and workflow).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const { DatabaseSync } = (process as any).getBuiltinModule('node:sqlite')
const root = path.join(__dirname, '../..')
const items = ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight']
const PLAIN = 'plain picture', OWN = new TextEncoder().encode('own picture')

let clock = 0
function setup(draw: Deps['draw'] = async () => OWN) {
  const db = new DatabaseSync(':memory:')
  for (const f of readdirSync(path.join(root, 'migrations')).filter(f => /^000[1-3]_/.test(f)).sort()) db.exec(readFileSync(path.join(root, 'migrations', f), 'utf8'))
  const add = (token: string, isPublic = 1, data = JSON.stringify(createBracket('Secret title', 'Food', 8, items))) =>
    db.prepare('INSERT INTO brackets VALUES (?,?,?,?,?,?,?,?,?,?)').run(`id-${token}`, 's', 'Secret title', 'Food', 8, data, isPublic, token, 1, 1)
  const store = new Map<string, Response>()
  const queries: string[] = []
  const env: Env = {
    DB: { prepare: sql => { queries.push(sql); return { bind: (...args) => ({ first: async () => db.prepare(sql).get(...args) ?? null }) } } },
    ASSETS: { fetch: async () => new Response(PLAIN) },
  }
  let now = (clock += 3_600_000) // a fresh minute, and nothing remembered, for each test
  const deps: Deps = {
    draw: vi.fn(draw), now: () => now, waitUntil: () => {},
    cache: { match: async k => store.get(k)?.clone(), put: async (k, r) => { store.set(k, r) } },
  }
  const get = (address: string, init?: RequestInit) => handle(new Request(`https://rankworld.net${address}`, init), env, deps)
  return { db, add, env, deps, store, queries, get, pass: (ms: number) => { now += ms } }
}
const V = '0'.repeat(14)

describe('share picture Worker', () => {
  it('gives a public bracket its own picture', async () => {
    const t = setup()
    t.add('public0001')
    const res = await t.get(`/og/public0001/${V}.png`)
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('image/png')
    expect(await res.text()).toBe('own picture')
  })

  it.each(['hidden0001', 'unknown001', 'corrupt001', 'toobig0001'])('gives %s the plain picture and draws nothing', async token => {
    const t = setup()
    t.add('hidden0001', 0)
    t.add('corrupt001', 1, '{broken')
    t.add('toobig0001', 1, JSON.stringify({ ...createBracket('Big', '', 8, items), pad: 'x'.repeat(200_001) }))
    const res = await t.get(`/og/${token}/${V}.png`)
    expect([res.status, await res.text()]).toEqual([200, PLAIN])
    expect(t.deps.draw).not.toHaveBeenCalled()
    expect(t.store.size).toBe(0)
  })

  it('takes the picture away when a bracket is hidden, cached or not', async () => {
    const t = setup()
    t.add('public0001')
    const address = `/og/public0001/${V}.png`
    await t.get(address)
    expect(t.store.size).toBe(1)
    t.db.exec('UPDATE brackets SET is_public = 0')
    expect(await (await t.get(address)).text()).toBe(PLAIN)
  })

  it('is found by share token only, as the pages link to it', async () => {
    const t = setup()
    t.add('public0001')
    t.db.exec("UPDATE brackets SET id = 'abcdefghij'")
    expect(await (await t.get(`/og/abcdefghij/${V}.png`)).text()).toBe(PLAIN)
  })

  it('draws once, whatever versions and query strings are asked for', async () => {
    const t = setup()
    t.add('public0001')
    for (let i = 0; i < 20; i++) await (await t.get(`/og/public0001/${String(i).padStart(14, '0')}.png?x=${i}`)).text()
    expect(t.deps.draw).toHaveBeenCalledTimes(1)
    const card = cardOf(t.db.prepare('SELECT * FROM brackets').get())!
    expect([...t.store.keys()]).toEqual([`https://share-pictures.invalid${cardPath('public0001', card)}`])
  })

  it('draws once for requests that arrive together', async () => {
    const t = setup(() => new Promise(done => setTimeout(() => done(OWN), 20)))
    t.add('public0001')
    const all = await Promise.all(Array.from({ length: 5 }, () => t.get(`/og/public0001/${V}.png`).then(r => r.text())))
    expect(all).toEqual(Array(5).fill('own picture'))
    expect(t.deps.draw).toHaveBeenCalledTimes(1)
  })

  it('keeps its own copies under an address nobody can open', async () => {
    // Under the public address the network could hand out a hidden bracket's picture if the route ever goes.
    const t = setup()
    t.add('public0001')
    await t.get(`/og/public0001/${V}.png`)
    for (const key of t.store.keys()) expect(new URL(key).hostname).toMatch(/\.invalid$/)
  })

  it('has handed over a drawing before it waits for it, so it goes on when its request is cut off', async () => {
    let finish = (_: Uint8Array) => {}
    const t = setup(() => new Promise(done => { finish = done }))
    t.add('public0001')
    const kept: Promise<unknown>[] = []
    t.deps.waitUntil = work => { kept.push(work) }
    const first = t.get(`/og/public0001/${V}.png`)
    await vi.waitFor(() => expect(t.deps.draw).toHaveBeenCalledTimes(1))
    expect(kept).toHaveLength(1)
    finish(OWN)
    await kept[0]
    expect(await (await first).text()).toBe('own picture')
  })

  it('gives the plain picture when a drawing takes too long, and draws again for the next request', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.useFakeTimers()
    let stuck = true
    const t = setup(() => stuck ? new Promise(() => {}) : Promise.resolve(OWN))
    t.add('public0001')
    const waiting = [0, 1].map(() => t.get(`/og/public0001/${V}.png`))
    await vi.advanceTimersByTimeAsync(DRAW_LIMIT)
    for (const res of await Promise.all(waiting)) expect(await res.text()).toBe(PLAIN)
    stuck = false
    expect(await (await t.get(`/og/public0001/${V}.png`)).text()).toBe('own picture')
    expect(t.deps.draw).toHaveBeenCalledTimes(2)
    vi.useRealTimers()
    quiet.mockRestore()
  })

  it.each([
    ['fails', async () => { throw new Error('no') }],
    ["can't draw the title", async () => null],
    ['makes too big a file', async () => new Uint8Array(MAX_PNG_BYTES + 1)],
  ])('gives the plain picture for a short time when drawing %s', async (_name, draw) => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
    const t = setup(draw)
    t.add('public0001')
    const res = await t.get(`/og/public0001/${V}.png`)
    expect([res.status, res.headers.get('cache-control'), await res.text()]).toEqual([200, 'public, max-age=60', PLAIN])
    expect(t.store.size).toBe(0)
    expect(JSON.stringify(quiet.mock.calls)).not.toContain('Secret')
    quiet.mockRestore()
  })

  it('gives the plain picture when the database is down', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
    const t = setup()
    t.env.DB.prepare = () => { throw new Error('down') }
    expect(await (await t.get(`/og/public0001/${V}.png`)).text()).toBe(PLAIN)
    quiet.mockRestore()
  })

  it('stops drawing after its limit for the minute', async () => {
    const t = setup()
    for (let i = 0; i <= MAX_DRAWS; i++) t.add(`busy${String(i).padStart(6, '0')}`)
    const texts: string[] = []
    for (let i = 0; i <= MAX_DRAWS; i++) texts.push(await (await t.get(`/og/busy${String(i).padStart(6, '0')}/${V}.png`)).text())
    expect(t.deps.draw).toHaveBeenCalledTimes(MAX_DRAWS)
    expect(texts.at(-1)).toBe(PLAIN)
  })

  it.each([
    ["can't be drawn", null],
    ['makes too big a file', new Uint8Array(MAX_PNG_BYTES + 1)],
  ])('remembers for ten minutes that a card that %s has no picture', async (_name, result) => {
    let bad = true
    const t = setup(async () => bad ? result : OWN)
    t.add('nodraw0001')
    const address = `/og/nodraw0001/${V}.png`
    for (let i = 0; i < 3; i++) expect(await (await t.get(address)).text()).toBe(PLAIN)
    expect(t.deps.draw).toHaveBeenCalledTimes(1)
    bad = false
    t.pass(FAILED_SECONDS * 1000 - 1)
    expect(await (await t.get(address)).text()).toBe(PLAIN)
    t.pass(1)
    expect(await (await t.get(address)).text()).toBe('own picture')
  })

  it('remembers the card and not the bracket: changed, it is drawn at once', async () => {
    let bad = true
    const t = setup(async () => bad ? null : OWN)
    t.add('changed001')
    const address = `/og/changed001/${V}.png`
    expect(await (await t.get(address)).text()).toBe(PLAIN)
    bad = false
    expect(await (await t.get(address)).text()).toBe(PLAIN)
    t.db.prepare('UPDATE brackets SET data = ?').run(JSON.stringify(createBracket('Another title', 'Food', 8, items)))
    expect(await (await t.get(address)).text()).toBe('own picture')
  })

  it('remembers at most 1000 cards, and lets the oldest go first', () => {
    expect(MAX_FAILED).toBe(1000)
    const kept = remembered(MAX_FAILED, 1000)
    for (let i = 0; i < MAX_FAILED; i++) kept.add(`card${i}`, 0)
    kept.add('card0', 0) // come again, so no longer the oldest
    kept.add('one more', 0)
    const held = Array.from({ length: MAX_FAILED }, (_, i) => `card${i}`).filter(k => kept.has(k, 1))
    expect([held.length, kept.has('card0', 1), kept.has('card1', 1), kept.has('one more', 1)]).toEqual([MAX_FAILED - 1, true, false, true])
  })

  it.each(['/og/', '/og/x', '/og/public0001.png', "/og/' OR 1=1 --/x.png", `/og/public0001/${V}.svg`])('never asks the database about %s', async address => {
    const t = setup()
    t.add('public0001')
    expect(await (await t.get(address)).text()).toBe(PLAIN)
    expect(t.queries).toEqual([])
  })

  it('answers HEAD without a body and refuses anything that writes', async () => {
    const t = setup()
    t.add('public0001')
    const head = await t.get(`/og/public0001/${V}.png`, { method: 'HEAD' })
    expect([head.status, await head.text()]).toEqual([200, ''])
    for (const method of ['POST', 'PUT', 'DELETE']) expect((await t.get(`/og/public0001/${V}.png`, { method })).status).toBe(405)
  })

  it('only ever reads the database', () => {
    const files = readdirSync(path.join(root, 'workers/og')).filter(f => f.endsWith('.ts') && !f.endsWith('.check.ts'))
    const source = files.map(f => readFileSync(path.join(root, 'workers/og', f), 'utf8')).join('\n')
    expect(source).not.toMatch(/\b(INSERT INTO|UPDATE \w+ SET|DELETE FROM|DROP TABLE|ALTER TABLE|CREATE TABLE)\b/)
    expect(source.match(/\.prepare\(/g)).toHaveLength(1)
  })

  it('takes only /og/* from the site, and shows nothing of its own elsewhere', () => {
    const config = readFileSync(path.join(root, 'workers/og/wrangler.toml'), 'utf8')
    // No log of each request: it would hold the visitor's address.
    expect(config).toMatch(/\[observability\.logs\]\nenabled = true\ninvocation_logs = false\n/)
    expect(config.match(/pattern = .*/g)).toEqual(['pattern = "rankworld.net/og/*"'])
    expect(config).toContain('workers_dev = false')
    expect(config).toContain('run_worker_first = true')
  })

  it('has a release queue for each branch', () => {
    expect(readFileSync(path.join(root, '.github/workflows/og-worker.yml'), 'utf8')).toContain('  group: og-worker-${{ github.ref }}\n')
  })

  it('runs with the date from which one request may wait for another one’s work', () => {
    const date = /compatibility_date = "(.+)"/.exec(readFileSync(path.join(root, 'workers/og/wrangler.toml'), 'utf8'))![1]
    expect(date >= '2024-10-14').toBe(true)
  })
})

describe('work that several requests wait for', () => {
  const setup = () => {
    let now = 0
    const kept: Promise<unknown>[] = []
    return { work: sharedWork<string>(1000), kept, wait: { waitUntil: (p: Promise<unknown>) => { kept.push(p) }, now: () => now }, pass: async (ms: number) => { now += ms; await vi.advanceTimersByTimeAsync(ms) } }
  }
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { expect(vi.getTimerCount()).toBe(0); vi.useRealTimers() })

  it('is started once, handed over at once, and forgotten when it is done', async () => {
    const t = setup(), start = vi.fn(async () => 'done')
    const all = [t.work.get('a', start, t.wait), t.work.get('a', start, t.wait)]
    expect([start.mock.calls.length, t.kept.length]).toEqual([1, 1])
    expect(await Promise.all(all)).toEqual(['done', 'done'])
    await t.kept[0]
    expect(t.work.running('a', t.wait)).toBe(false)
  })
  it('is forgotten when it fails, and never leaves an unhandled failure', async () => {
    const t = setup()
    await expect(t.work.get('a', async () => { throw new Error('no') }, t.wait)).rejects.toThrow('no')
    await expect(t.kept[0]).resolves.toBeUndefined()
    expect(await t.work.get('a', async () => 'again', t.wait)).toBe('again')
  })
  it('is given up after the limit, counted from its start, by everyone who waits', async () => {
    const t = setup(), never = () => new Promise<string>(() => {})
    const first = expect(t.work.get('a', never, t.wait)).rejects.toThrow('too long')
    await t.pass(600)
    const second = expect(t.work.get('a', never, t.wait)).rejects.toThrow('too long')
    await t.pass(400)
    await Promise.all([first, second])
    expect(await t.work.get('a', async () => 'again', t.wait)).toBe('again')
  })
  it('is started again when the request that would have given up on it is gone', async () => {
    const t = setup()
    t.work.get('a', () => new Promise<string>(() => {}), t.wait).catch(() => {})
    vi.clearAllTimers() // a request that is cut off takes its timers with it
    await t.pass(1000)
    expect(t.work.running('a', t.wait)).toBe(false)
    expect(await t.work.get('a', async () => 'again', t.wait)).toBe('again')
  })
  it('that comes in late doesn’t undo what replaced it', async () => {
    const t = setup()
    let finish = (_: string) => {}
    const slow = expect(t.work.get('a', () => new Promise<string>(done => { finish = done }), t.wait)).rejects.toThrow('too long')
    await t.pass(1000)
    await slow
    const next = t.work.get('a', () => new Promise<string>(done => setTimeout(() => done('new'), 500)), t.wait)
    finish('old')
    await t.pass(0)
    expect(t.work.running('a', t.wait)).toBe(true)
    await t.pass(500)
    expect(await next).toBe('new')
  })
  it('gives up on a font before the picture that needs it', () => {
    expect(FONT_LIMIT).toBeLessThan(DRAW_LIMIT)
    expect(DRAW_LIMIT).toBeLessThanOrEqual(8000)
  })
})
