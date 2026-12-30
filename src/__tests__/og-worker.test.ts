import { describe, it, expect, vi } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { createBracket } from '@/lib/bracket'
import { cardPath, cardOf } from '@/lib/ogcard'
import { handle, MAX_DRAWS, MAX_PNG_BYTES, type Deps, type Env } from '../../workers/og/handler'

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
  const now = (clock += 120_000) // a fresh minute for each test
  const deps: Deps = {
    draw: vi.fn(draw), now: () => now, waitUntil: () => {},
    cache: { match: async k => store.get(k)?.clone(), put: async (k, r) => { store.set(k, r) } },
  }
  const get = (address: string, init?: RequestInit) => handle(new Request(`https://rankworld.net${address}`, init), env, deps)
  return { db, add, env, deps, store, queries, get }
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
    expect([...t.store.keys()]).toEqual([`https://rankworld.net${cardPath('public0001', card)}`])
  })

  it('draws once for requests that arrive together', async () => {
    const t = setup(() => new Promise(done => setTimeout(() => done(OWN), 20)))
    t.add('public0001')
    const all = await Promise.all(Array.from({ length: 5 }, () => t.get(`/og/public0001/${V}.png`).then(r => r.text())))
    expect(all).toEqual(Array(5).fill('own picture'))
    expect(t.deps.draw).toHaveBeenCalledTimes(1)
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
    expect(config.match(/pattern = .*/g)).toEqual(['pattern = "rankworld.net/og/*"'])
    expect(config).toContain('workers_dev = false')
    expect(config).toContain('run_worker_first = true')
  })
})
