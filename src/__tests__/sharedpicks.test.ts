// A shared bracket is one copy that everyone with the link fills in. These tests play it through the
// API with a real database behind it, in many orders and from several visitors, and compare every
// answer with a sheet worked out here from the item names alone.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { createBracket } from '@/lib/bracket'
import type { BracketData, BracketSize, Match } from '@/lib/types'

vi.setConfig({ testTimeout: 60_000, hookTimeout: 30_000 })

// node:sqlite, loaded at runtime (same reason as backup.test.ts).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const { DatabaseSync } = (process as any).getBuiltinModule('node:sqlite')

const h = vi.hoisted(() => ({ env: {} as Record<string, unknown> }))
vi.mock('@cloudflare/next-on-pages', () => ({ getRequestContext: () => ({ env: h.env }) }))

type Handler = (req: Request, ctx: { params: Promise<{ id: string }> }) => Promise<Response>
let route: { GET: Handler; PUT: Handler }
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let db: any
/** Runs just before a bracket is saved. A test can wait here, or let someone else go first. */
let beforeSave: () => Promise<void>
let visitors = 0

beforeEach(async () => {
  vi.resetModules()
  visitors = 0
  beforeSave = async () => {}
  db = new DatabaseSync(':memory:')
  const dir = join(process.cwd(), 'migrations')
  for (const f of readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) db.exec(readFileSync(join(dir, f), 'utf8'))
  const statement = (sql: string, args: unknown[] = []) => {
    const ready = async () => { if (sql.startsWith('UPDATE brackets')) await beforeSave() }
    return {
      bind: (...a: unknown[]) => statement(sql, a),
      first: async () => { await ready(); return db.prepare(sql).get(...args) ?? null },
      all: async () => { await ready(); return { results: db.prepare(sql).all(...args) } },
      run: async () => { await ready(); return db.prepare(sql).run(...args) },
    }
  }
  h.env.DB = { prepare: (sql: string) => statement(sql) }
  route = await import('../../app/api/brackets/[id]/route')
})
afterEach(() => { db.close() })

// ── Visitors ──────────────────────────────────────────────────────────────────

type Side = 'left' | 'right' | 'finals'
interface Answer { status: number; body: { bracket?: BracketData; error?: string } }

class Visitor {
  cookie = ''
  readonly ip = `10.0.${visitors >> 8}.${visitors++ & 255}`

  readonly send = async (url: string | URL | Request, init?: RequestInit) => {
    const res = await route.PUT(new Request(`https://rankworld.test${url}`, {
      ...init, headers: { 'CF-Connecting-IP': this.ip, ...(this.cookie ? { cookie: this.cookie } : {}) },
    }), { params: Promise.resolve({ id: String(url).split('/').pop()! }) })
    this.cookie ||= res.headers.getSetCookie()[0]?.split(';')[0] ?? ''
    return res
  }
  async pick(id: string, side: Side, round: number, matchIdx: number, name: string): Promise<Answer> {
    const winner = itemNamed(id, name)
    const res = await this.send(`/api/brackets/${id}`, { method: 'PUT', body: JSON.stringify({ side, round, matchIdx, winner }) })
    return { status: res.status, body: await res.json() as Answer['body'] }
  }
  async open(id: string): Promise<BracketData> {
    const res = await route.GET(new Request(`https://rankworld.test/api/brackets/${id}`, { headers: { cookie: this.cookie } }),
      { params: Promise.resolve({ id }) })
    expect(res.status).toBe(200)
    return (await res.json() as { bracket: { data: BracketData } }).bracket.data
  }
}

const FEATURED = '5llvIfiKzIuu' // Best Animated Movies of All Time, 8 items
const stored = (id: string) => JSON.parse(db.prepare('SELECT data FROM brackets WHERE id = ?').get(id).data) as BracketData
const itemsOf = (b: BracketData) => [...b.left[0], ...b.right[0]].flatMap(m => [m.top!, m.bottom!])
const itemNamed = (id: string, name: string) => itemsOf(stored(id)).find(t => t.name === name)
const names = (n: number) => Array.from({ length: n }, (_, i) => `Snack ${i + 1}`)
const votes = (id: string) => db.prepare('SELECT COUNT(*) AS n FROM votes WHERE bracket_id = ?').get(id).n as number

/** A shared bracket, as the create page saves it. */
function share(size: BracketSize, change: (b: BracketData) => void = () => {}): string {
  const b = createBracket('Best snacks', 'Food', size, names(size))
  change(b)
  db.prepare('INSERT INTO brackets VALUES (?, ?, ?, ?, ?, ?, 1, ?, 1, 1)').run(b.id, 'someone', b.title, b.category, size, JSON.stringify(b), `share-${b.id}`)
  return b.id
}

// ── What the bracket should look like ─────────────────────────────────────────

interface Slot { top: string | null; bottom: string | null; winner: string | null }
const empty = (): Slot => ({ top: null, bottom: null, winner: null })

/** The matchups of a side in the order an item meets them, then the final. */
class Sheet {
  left: Slot[][]; right: Slot[][]
  finals = empty()

  constructor(items: string[]) {
    const half = items.length / 2
    const side = (own: string[]) => {
      const rounds: Slot[][] = [[]]
      for (let i = 0; i < half; i += 2) rounds[0].push({ top: own[i], bottom: own[i + 1], winner: null })
      for (let n = half / 4; n >= 1; n /= 2) rounds.push(Array.from({ length: n }, empty))
      return rounds
    }
    this.left = side(items.slice(0, half))
    this.right = side(items.slice(half))
  }
  at(side: Side, round: number, i: number): Slot { return side === 'finals' ? this.finals : this[side][round][i] }
  /** False when the item isn't in that matchup, or the matchup is still waiting for an item. */
  mark(side: Side, round: number, i: number, name: string): boolean {
    const here = this.at(side, round, i)
    if (!here.top || !here.bottom || (name !== here.top && name !== here.bottom)) return false
    if (here.winner === name) return true // already so
    here.winner = name
    if (side === 'finals') return true
    // The winner moves on, and everything that followed from the old pick is open again.
    let from = i, moving: string | null = name
    for (let r = round + 1; r < this[side].length; r++) {
      const next: Slot = this[side][r][from >> 1]
      next[from % 2 ? 'bottom' : 'top'] = moving
      next.winner = moving = null
      from >>= 1
    }
    this.finals[side === 'left' ? 'top' : 'bottom'] = moving
    this.finals.winner = null
    return true
  }
  matchups(): [Side, number, number][] {
    const rounds = this.left.flatMap((_, r) => (['left', 'right'] as const).flatMap(s => this[s][r].map((_, i): [Side, number, number] => [s, r, i])))
    return [...rounds, ['finals', 0, 0]]
  }
}
const slot = (m: Match): Slot => ({ top: m.top?.name ?? null, bottom: m.bottom?.name ?? null, winner: m.winner?.name ?? null })
const seen = (b: BracketData) => ({ left: b.left.map(r => r.map(slot)), right: b.right.map(r => r.map(slot)), finals: slot(b.finals), champion: b.champion?.name ?? null })
const drawn = ({ left, right, finals }: Sheet) => ({ left, right, finals, champion: finals.winner })

/** Picks the top item of every matchup that is still open, first round to final. */
async function finish(who: Visitor, id: string, sheet: Sheet) {
  for (const [side, r, i] of sheet.matchups()) {
    const { top, winner } = sheet.at(side, r, i)
    if (winner) continue
    expect((await who.pick(id, side, r, i, top!)).status).toBe(200)
    sheet.mark(side, r, i, top!)
  }
  expect(seen(await who.open(id))).toEqual(drawn(sheet))
  expect(sheet.finals.winner).not.toBeNull()
}
const other = (s: Slot) => (s.winner === s.top ? s.bottom : s.top)!

/** The same "random" numbers on every run. */
function dice(seed: number) {
  return (n: number) => {
    seed = (seed * 48271) % 2147483647
    return seed % n
  }
}

// ── Tests ─────────────────────────────────────────────────────────────────────

const SIZES: BracketSize[] = [8, 16, 32, 64]

describe.each(SIZES)('changing a pick on a shared bracket of %i', size => {
  it('any matchup, after a champion: the later rounds, the final and the champion are open again', async () => {
    const id = share(size), sheet = new Sheet(names(size))
    await finish(new Visitor(), id, sheet)
    for (const [side, r, i] of sheet.matchups()) {
      if (side === 'finals') continue
      const who = new Visitor()
      const what = `${side} round ${r} matchup ${i}`
      const finalist = side === 'left' ? 'top' : 'bottom'
      const was = sheet.finals[finalist]!, name = other(sheet.at(side, r, i))
      const res = await who.pick(id, side, r, i, name)
      sheet.mark(side, r, i, name)
      expect(res.status, what).toBe(200)
      expect(seen(res.body.bracket!), what).toEqual(drawn(sheet))
      expect(seen(await new Visitor().open(id)), what).toEqual(drawn(sheet))
      expect(sheet.finals.winner).toBeNull()

      // The final waits for this side, so it can't be picked yet.
      if (sheet.finals[finalist] === null) {
        const before = votes(id)
        expect((await who.pick(id, 'finals', 0, 0, was)).status, what).toBe(400)
        expect(votes(id)).toBe(before)
        expect(seen(await who.open(id)), what).toEqual(drawn(sheet))
      }
      await finish(who, id, sheet)
    }
  })

  it('any matchup, before the final is picked: that side’s finalist is open again', async () => {
    const id = share(size), sheet = new Sheet(names(size))
    await finish(new Visitor(), id, sheet)
    for (const side of ['left', 'right'] as const) {
      for (let r = 0; r < sheet[side].length; r++) {
        const who = new Visitor(), last = sheet[side].length - 1
        // Decide the last round again, which leaves both finalists in and the final open.
        const again = other(sheet[side][last][0])
        await who.pick(id, side, last, 0, again)
        sheet.mark(side, last, 0, again)
        expect(sheet.finals).toMatchObject({ top: expect.any(String), bottom: expect.any(String), winner: null })

        const name = other(sheet[side][r][0])
        const res = await who.pick(id, side, r, 0, name)
        sheet.mark(side, r, 0, name)
        expect(seen(res.body.bracket!), `${side} round ${r}`).toEqual(drawn(sheet))
        await finish(who, id, sheet)
      }
    }
  })

  it('300 picks by four visitors in any order, some for items no longer there', async () => {
    const id = share(size), sheet = new Sheet(names(size)), roll = dice(size)
    const people = Array.from({ length: 4 }, () => new Visitor())
    const count = { saved: 0, refused: 0, champions: 0 }
    const everyone = names(size), matchups = sheet.matchups()
    for (let n = 0; n < 300; n++) {
      // Mostly later rounds once they are ready, so the final comes up often.
      const ready = matchups.filter(m => sheet.at(...m).bottom && sheet.at(...m).top && !sheet.at(...m).winner)
      const [side, r, i] = ready.length && roll(4) ? ready[ready.length - 1 - roll(Math.min(3, ready.length))] : matchups[roll(matchups.length)]
      const here = sheet.at(side, r, i)
      const name = roll(6) ? (roll(2) ? here.top : here.bottom) ?? everyone[roll(size)] : everyone[roll(size)]
      const res = await people[roll(4)].pick(id, side, r, i, name)
      const fits = sheet.mark(side, r, i, name)
      expect(res.status, `pick ${n}`).toBe(fits ? 200 : 400)
      count[fits ? 'saved' : 'refused']++
      if (fits && side === 'finals') count.champions++
      expect(seen(await people[roll(4)].open(id)), `pick ${n}`).toEqual(drawn(sheet))
    }
    // The sequence really covered all three.
    expect(Math.min(count.saved, count.refused, count.champions), JSON.stringify(count)).toBeGreaterThan(0)
  })
})

describe('a pick that is already so', () => {
  it('keeps every later pick, whoever sends it', async () => {
    const id = share(16), sheet = new Sheet(names(16))
    await finish(new Visitor(), id, sheet)
    const friend = new Visitor()
    for (const m of sheet.matchups()) {
      const res = await friend.pick(id, ...m, sheet.at(...m).winner!)
      expect(res.status).toBe(200)
      expect(seen(res.body.bracket!)).toEqual(drawn(sheet))
    }
    expect(seen(await friend.open(id))).toEqual(drawn(sheet))
  })
})

describe('a saved bracket whose final doesn’t match its last rounds', () => {
  // Left side open again in the first round, with a finalist (and perhaps a champion) still in place.
  const mismatched = (decided: boolean) => share(8, b => {
    const [a, c] = [b.left[0][0], b.left[0][1]], [e, g] = [b.right[0][0], b.right[0][1]]
    a.winner = a.bottom; c.winner = c.top
    Object.assign(b.left[1][0], { top: a.bottom, bottom: c.top })
    e.winner = e.top; g.winner = g.top
    Object.assign(b.right[1][0], { top: e.top, bottom: g.top, winner: e.top })
    Object.assign(b.finals, { top: a.top, bottom: e.top, winner: decided ? a.top : null })
    b.champion = b.finals.winner
  })

  it.each([false, true])('opens as saved, and the final waits for both sides (champion: %s)', async decided => {
    const id = mismatched(decided), before = stored(id), who = new Visitor()
    expect(await who.open(id)).toEqual(before)
    for (const finalist of ['top', 'bottom'] as const) {
      expect((await who.pick(id, 'finals', 0, 0, before.finals[finalist]!.name)).status).toBe(400)
    }
    expect(stored(id)).toEqual(before)
    expect(votes(id)).toBe(0)
  })

  it.each([false, true])('is right again after the next pick on that side (champion: %s)', async decided => {
    const id = mismatched(decided), who = new Visitor()
    const { bracket } = (await who.pick(id, 'left', 1, 0, 'Snack 2')).body
    expect(slot(bracket!.finals)).toEqual({ top: 'Snack 2', bottom: 'Snack 5', winner: null })
    expect(bracket!.champion).toBeNull()
    expect((await who.pick(id, 'finals', 0, 0, 'Snack 2')).body.bracket!.champion!.name).toBe('Snack 2')
  })
})

describe('featured brackets', () => {
  it('300 picks by three visitors: each has their own copy, and a later pick stands while its item is in', async () => {
    const row = () => db.prepare('SELECT * FROM brackets WHERE id = ?').get(FEATURED)
    const before = row(), items = itemsOf(stored(FEATURED)).map(t => t.name), roll = dice(7)
    const people = Array.from({ length: 3 }, () => ({ who: new Visitor(), picks: new Map<string, string>() }))
    /** One visitor's bracket: all their picks from the first round on, leaving out the ones that don't fit. */
    const filled = (picks: Map<string, string>) => {
      const sheet = new Sheet(items)
      for (const m of sheet.matchups()) if (picks.has(m.join())) sheet.mark(...m, picks.get(m.join())!)
      return sheet
    }
    let champions = 0
    for (let n = 0; n < 300; n++) {
      const { who, picks } = people[roll(3)]
      const sheet = filled(picks), matchups = sheet.matchups()
      const m = matchups[roll(matchups.length)], here = sheet.at(...m)
      const name = (roll(2) ? here.top : here.bottom) ?? items[roll(8)]
      const res = await who.pick(FEATURED, ...m, name)
      const fits = sheet.mark(...m, name)
      expect(res.status, `pick ${n}`).toBe(fits ? 200 : 400)
      if (fits) {
        picks.set(m.join(), name)
        expect(seen(res.body.bracket!), `pick ${n}`).toEqual(drawn(filled(picks)))
        if (res.body.bracket!.champion) champions++
      }
      for (const p of people) expect(seen(await p.who.open(FEATURED)), `pick ${n}`).toEqual(drawn(filled(p.picks)))
    }
    expect(champions).toBeGreaterThan(0)
    expect(row()).toEqual(before)
    expect(votes(FEATURED)).toBe(people.reduce((sum, p) => sum + p.picks.size, 0))
  })
})
