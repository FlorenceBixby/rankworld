// Plays Rankworld from start to finish the way a visitor's browser does: plain requests to the
// API, cookies kept between them, and a real database behind it. How the site is built is hidden
// in flows/site.ts, so these flows can check another build of the site without being changed.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BracketData, Match, Team } from '@/lib/types'
import { HUMAN, SECRET, openSite, type Site } from './flows/site'

// Whole visits, not single calls, so allow more than the usual 5 seconds on a busy computer.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

let site: Site
let visitors = 0
beforeEach(async () => { visitors = 0; site = await openSite() })
afterEach(() => {
  expect(site.strays).toEqual([])
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

// ── A visitor ─────────────────────────────────────────────────────────────────

type Side = 'left' | 'right' | 'finals'
interface Answer { status: number; headers: Headers; body: Record<string, unknown> }
interface Listed { id: string; title: string; category: string; size: number; share_token: string; created_at: number }

class Visitor {
  cookies = new Map<string, string>()
  constructor(readonly ip = `10.0.0.${++visitors}`, readonly also: Record<string, string> = {}) {}

  async call(method: string, path: string, body?: unknown): Promise<Answer> {
    const headers: Record<string, string> = { ...this.also, 'CF-Connecting-IP': this.ip }
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    if (this.cookies.size) headers.cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ')
    const res = await site.send(new Request(`https://rankworld.test${path}`, {
      method, headers, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    }))
    for (const c of res.headers.getSetCookie()) {
      const [, name, value] = /^([^=]+)=([^;]*)/.exec(c)!
      this.cookies.set(name, value)
    }
    return { status: res.status, headers: res.headers, body: await res.json() as Record<string, unknown> }
  }

  create(items: string[], more: object = {}) {
    return this.call('POST', '/api/brackets', { title: 'Best snacks', category: 'Food', size: items.length, items, turnstileToken: HUMAN, ...more })
  }
  async list(page = 0) {
    return (await this.call('GET', `/api/brackets?page=${page}`)).body.brackets as Listed[]
  }
  /** What the visitor sees after opening or reloading the bracket. */
  async open(key: string) {
    const r = await this.call('GET', `/api/brackets/${key}`)
    expect(r.status).toBe(200)
    return (r.body.bracket as { data: BracketData }).data
  }
  /** Sends one pick, as the page does: the human check's answer goes along until the site knows this visitor. */
  pick(id: string, side: unknown, round: unknown, matchIdx: unknown, winner: unknown, more: object = {}) {
    const known = this.cookies.has('rw_verified') ? {} : { turnstileToken: HUMAN }
    return this.call('PUT', `/api/brackets/${id}`, { side, round, matchIdx, winner, ...known, ...more })
  }
}

// ── What the bracket should look like ─────────────────────────────────────────
// Worked out here from the item names alone, so a mistake in the site can't hide in the test.

interface Slot { top: string | null; bottom: string | null; winner: string | null }
class Sheet {
  left: Slot[][]; right: Slot[][]
  finals: Slot = { top: null, bottom: null, winner: null }
  champion: string | null = null

  constructor(items: string[]) {
    const half = items.length / 2
    const side = (names: string[]) => {
      const rounds: Slot[][] = [[]]
      for (let i = 0; i < half; i += 2) rounds[0].push({ top: names[i], bottom: names[i + 1], winner: null })
      for (let n = half / 4; n >= 1; n /= 2) rounds.push(Array.from({ length: n }, () => ({ top: null, bottom: null, winner: null })))
      return rounds
    }
    this.left = side(items.slice(0, half))
    this.right = side(items.slice(half))
  }
  at(side: Side, round: number, i: number) { return side === 'finals' ? this.finals : this[side][round][i] }
  /** Marks a first-time pick and moves the winner on. */
  mark(side: Side, round: number, i: number, name: string) {
    this.at(side, round, i).winner = name
    if (side === 'finals') { this.champion = name; return }
    const next = this[side][round + 1]?.[Math.floor(i / 2)]
    if (next) next[i % 2 ? 'bottom' : 'top'] = name
    else this.finals[side === 'left' ? 'top' : 'bottom'] = name
  }
  /** Every matchup from the first round to the final. */
  matchups(): [Side, number, number][] {
    const rounds = this.left.flatMap((_, r) => (['left', 'right'] as const).flatMap(s => this[s][r].map((_, i): [Side, number, number] => [s, r, i])))
    return [...rounds, ['finals', 0, 0]]
  }
}
const slot = (m: Match): Slot => ({ top: m.top?.name ?? null, bottom: m.bottom?.name ?? null, winner: m.winner?.name ?? null })
const seen = (b: BracketData) => ({
  left: b.left.map(r => r.map(slot)), right: b.right.map(r => r.map(slot)), finals: slot(b.finals), champion: b.champion?.name ?? null,
})
const drawn = ({ left, right, finals, champion }: Sheet) => ({ left, right, finals, champion })
const itemsOf = (b: BracketData) => [...b.left[0], ...b.right[0]].flatMap(m => [m.top!.name, m.bottom!.name])

/** Whether to pick the bottom item. Differs from matchup to matchup, so a mix-up between two shows. */
type Taste = (side: Side, round: number, i: number) => boolean
const mixed: Taste = (side, round, i) => (round + i + (side === 'right' ? 1 : 0)) % 2 === 1
const opposite: Taste = (...m) => !mixed(...m)

/** Makes every pick still open, checking the whole bracket after each one. */
async function play(who: Visitor, id: string, sheet: Sheet, taste: Taste, matchups = sheet.matchups()) {
  let page = await who.open(id)
  for (const [side, round, i] of matchups) {
    const { top, bottom } = side === 'finals' ? page.finals : page[side][round][i]
    const winner = taste(side, round, i) ? bottom : top
    const r = await who.pick(id, side, round, i, winner)
    expect(r.status).toBe(200)
    sheet.mark(side, round, i, winner!.name)
    page = r.body.bracket as BracketData
    expect(seen(page)).toEqual(drawn(sheet))
  }
  return page
}

const names = (n: number) => Array.from({ length: n }, (_, i) => `Snack ${i + 1}`)
const FEATURED = '5llvIfiKzIuu' // Best Animated Movies of All Time, 8 items
const saved = (table: 'votes' | 'brackets' | 'reports') => site.sql(`SELECT COUNT(*) AS n FROM ${table}`)[0].n

async function made(who: Visitor, items: string[]) {
  const r = await who.create(items)
  expect(r.status).toBe(201)
  return r.body as { id: string; shareToken: string }
}

// ── Flows ─────────────────────────────────────────────────────────────────────

describe('create a bracket and play it to a champion', () => {
  it.each([8, 16, 32, 64])('%i items', async size => {
    const items = names(size)
    items[0] = 'Crème brûlée'
    items[size - 1] = `"Mac" & cheese's <best>`
    const who = new Visitor()
    const { id, shareToken } = await made(who, items.map(i => ` ${i} `))

    // The creator lands on the shared address; every item is there, in the order entered.
    const first = await who.open(shareToken)
    expect(first).toEqual(await who.open(id))
    expect(first).toMatchObject({ id, title: 'Best snacks', category: 'Food', size })
    const sheet = new Sheet(items)
    expect(seen(first)).toEqual(drawn(sheet))

    // Half the picks, a reload, then the rest.
    const all = sheet.matchups()
    expect(all).toHaveLength(size - 1)
    const half = Math.floor(all.length / 2)
    await play(who, id, sheet, mixed, all.slice(0, half))
    expect(seen(await who.open(shareToken))).toEqual(drawn(sheet))
    const end = await play(who, id, sheet, mixed, all.slice(half))

    expect(end.champion!.name).toBe(sheet.finals.top)
    expect(await who.open(shareToken)).toEqual(end)
    expect(saved('votes')).toBe(size - 1)
    // Asked once to create and once for the first pick, then remembered.
    expect(site.checks()).toBe(2)
  })

  it('shows the new bracket first in the list, to everyone', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-02-01T12:00:00Z') })
    const { id, shareToken } = await made(new Visitor(), names(8))
    const list = await new Visitor().list()
    expect(list[0]).toEqual({ id, title: 'Best snacks', category: 'Food', size: 8, share_token: shareToken, created_at: Date.now() / 1000 })
    expect(list).toHaveLength(saved('brackets') as number)
  })

  it('lists twenty at a time, newest first, with every bracket on one page', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-02-01T12:00:00Z') })
    const ids: string[] = []
    for (let i = 0; i < 15; i++) {
      vi.setSystemTime(Date.now() + 1000)
      ids.unshift((await made(new Visitor(), names(8))).id)
    }
    const who = new Visitor(), all = saved('brackets') as number
    const pages = [await who.list(0), await who.list(1), await who.list(2)]
    expect(pages.map(p => p.length)).toEqual([20, all - 20, 0])
    expect(pages[0].slice(0, 15).map(b => b.id)).toEqual(ids)
    expect(new Set(pages.flat().map(b => b.id)).size).toBe(all)
  })

  it('is one shared copy: a friend carries on where the creator stopped', async () => {
    const creator = new Visitor(), friend = new Visitor()
    const { id, shareToken } = await made(creator, names(8))
    const sheet = new Sheet(names(8))
    await play(creator, id, sheet, mixed, sheet.matchups().slice(0, 4))
    expect(seen(await friend.open(shareToken))).toEqual(drawn(sheet))
    const end = await play(friend, id, sheet, opposite, sheet.matchups().slice(4))
    expect(end.champion).not.toBeNull()
    expect(await creator.open(shareToken)).toEqual(end)
  })

  it('keeps two brackets made by one visitor apart', async () => {
    const who = new Visitor()
    const one = await made(who, names(8)), two = await made(who, names(8))
    const sheet = new Sheet(names(8))
    await play(who, one.id, sheet, mixed)
    expect(seen(await who.open(two.id))).toEqual(drawn(new Sheet(names(8))))
  })
})

describe('featured brackets', () => {
  it('every one opens empty and plays to a champion', async () => {
    const list = await new Visitor().list()
    expect(list.length).toBeGreaterThan(0)
    expect(list).toHaveLength(saved('brackets') as number)
    for (const b of list) {
      const fan = new Visitor()
      const start = await fan.open(b.share_token)
      const sheet = new Sheet(itemsOf(start))
      expect(new Set(itemsOf(start)).size).toBe(b.size)
      expect(seen(start)).toEqual(drawn(sheet))
      expect((await play(fan, b.id, sheet, mixed)).champion).not.toBeNull()
    }
  })

  it('two visitors taking turns never see each other’s picks', async () => {
    const before = site.sql('SELECT * FROM brackets WHERE id = ?', FEATURED)
    const ann = new Visitor(), ben = new Visitor()
    const items = itemsOf(await ann.open(FEATURED))
    const hers = new Sheet(items), his = new Sheet(items)
    for (const m of hers.matchups()) {
      await play(ann, FEATURED, hers, mixed, [m])
      await play(ben, FEATURED, his, opposite, [m])
    }
    expect(seen(await ann.open(FEATURED))).toEqual(drawn(hers))
    expect(seen(await ben.open(FEATURED))).toEqual(drawn(his))
    expect(hers.champion).not.toBe(his.champion)

    // Someone new starts from an empty bracket, and the featured bracket itself hasn't changed.
    expect(seen(await new Visitor().open(FEATURED))).toEqual(drawn(new Sheet(items)))
    expect(site.sql('SELECT * FROM brackets WHERE id = ?', FEATURED)).toEqual(before)
  })

  it('shows a visitor their own picks at the shared address too', async () => {
    const who = new Visitor()
    const { share_token } = (await who.list()).find(b => b.id === FEATURED)!
    const sheet = new Sheet(itemsOf(await who.open(share_token)))
    await play(who, FEATURED, sheet, mixed, sheet.matchups().slice(0, 3))
    expect(seen(await who.open(share_token))).toEqual(drawn(sheet))
    expect(await who.open(share_token)).toEqual(await who.open(FEATURED))
  })

  it('keeps one visitor’s picks on two featured brackets apart', async () => {
    const who = new Visitor()
    // Made brackets number their items the same way, so a pick from one would fit the other.
    const one = (await made(who, names(8))).id, two = (await made(who, names(8))).id
    site.sql("UPDATE brackets SET owner_session = 'featured' WHERE id IN (?, ?)", one, two)
    const first = new Sheet(names(8)), second = new Sheet(names(8))
    await play(who, one, first, mixed)
    expect(seen(await who.open(two))).toEqual(drawn(second))
    await play(who, two, second, opposite, second.matchups().slice(0, 4))
    expect(seen(await who.open(one))).toEqual(drawn(first))
    expect(seen(await who.open(two))).toEqual(drawn(second))
  })

  it('can be played right side first', async () => {
    const who = new Visitor()
    const sheet = new Sheet(itemsOf(await who.open(FEATURED)))
    const order = { right: 0, left: 1, finals: 2 }
    const end = await play(who, FEATURED, sheet, opposite, sheet.matchups().sort((a, b) => order[a[0]] - order[b[0]]))
    expect(await who.open(FEATURED)).toEqual(end)
  })

  it('shows how the crowd picked, from the tenth person to finish', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-02-01T12:00:00Z') })
    const start = await new Visitor().open(FEATURED)
    const tops: Taste = () => false, bottoms: Taste = () => true
    const crowd = async () => (await new Visitor().call('GET', `/api/brackets/${FEATURED}?crowd=1`)).body.crowd as {
      finished: number; champions: { id: string; count: number }[] | null; pairs: { a: string; b: string; wins: number; total: number }[]
    }
    for (let i = 0; i < 9; i++) await play(new Visitor(), FEATURED, new Sheet(itemsOf(start)), i < 7 ? tops : bottoms)
    expect(await crowd()).toMatchObject({ finished: 9, champions: null, pairs: [] })

    await play(new Visitor(), FEATURED, new Sheet(itemsOf(start)), bottoms)
    vi.setSystemTime(Date.now() + 61_000) // totals are worked out again after a minute
    const { finished, champions, pairs } = await crowd()
    expect(finished).toBe(10)
    expect(champions).toEqual([{ id: start.left[0][0].top!.id, count: 7 }, { id: start.right[0][1].bottom!.id, count: 3 }])
    // In every first-round matchup the top item won 7 of 10.
    for (const { top, bottom } of [...start.left[0], ...start.right[0]]) {
      const pair = pairs.find(p => [p.a, p.b].sort().join() === [top!.id, bottom!.id].sort().join())
      expect(pair && { total: pair.total, top: pair.a === top!.id ? pair.wins : pair.total - pair.wins }).toEqual({ total: 10, top: 7 })
    }
  })

  it('has no crowd for a bracket someone made', async () => {
    const who = new Visitor()
    const { id } = await made(who, names(8))
    await play(who, id, new Sheet(names(8)), mixed)
    expect((await who.call('GET', `/api/brackets/${id}?crowd=1`)).body).toEqual({ crowd: null })
  })
})

describe('cookies', () => {
  it('a first pick is remembered by two cookies with the usual names, flags and lifetimes', async () => {
    const who = new Visitor()
    const { top } = (await who.open(FEATURED)).left[0][0]
    const now = Date.now()
    const set = (await who.pick(FEATURED, 'left', 0, 0, top)).headers.getSetCookie()
    expect(set.map(c => c.split('=')[0])).toEqual(['rw_session', 'rw_verified'])
    for (const c of set) expect(c.split('; ').slice(1, 5)).toEqual(['Path=/', 'HttpOnly', 'Secure', 'SameSite=Lax'])
    const days = (Date.parse(/Expires=([^;]+)/.exec(set[0])![1]) - now) / 86_400_000
    expect(days).toBeCloseTo(90, 2)
    expect(set[1]).toMatch(/; Max-Age=86400$/)
    // Nothing is set again on the next pick.
    const { top: next } = (await who.open(FEATURED)).left[0][1]
    expect((await who.pick(FEATURED, 'left', 0, 1, next)).headers.getSetCookie()).toEqual([])
  })

  it('making a bracket starts a visit, and the next bracket belongs to it too', async () => {
    const who = new Visitor()
    const set = (await who.create(names(8))).headers.getSetCookie()
    expect(set).toHaveLength(1)
    expect(set[0]).toMatch(/^rw_session=[^;]{32}; Path=\/; HttpOnly; Secure; SameSite=Lax; Expires=/)
    expect((await who.create(names(8))).headers.getSetCookie()).toEqual([])
    const owners = site.sql("SELECT owner_session FROM brackets WHERE title = 'Best snacks'").map(r => r.owner_session)
    expect(owners).toEqual(Array(2).fill(who.cookies.get('rw_session')))
  })

  it('asks again when the remembered human check is changed, borrowed or a day old', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-02-01T12:00:00Z') })
    const who = new Visitor(), friend = new Visitor()
    const { top } = (await who.open(FEATURED)).left[0][0]
    for (const v of [who, friend]) expect((await v.pick(FEATURED, 'left', 0, 0, top)).status).toBe(200)
    const good = who.cookies.get('rw_verified')!, [until, mark] = good.split('.')
    const others = [
      `${until}.${mark.slice(0, -1)}${mark.endsWith('0') ? '1' : '0'}`,
      `${Number(until) + 86_400}.${mark}`,
      until,
      'yes',
      friend.cookies.get('rw_verified')!,
    ]
    const tryIt = async (value: string) => {
      who.cookies.set('rw_verified', value)
      const r = await who.pick(FEATURED, 'left', 0, 1, (await who.open(FEATURED)).left[0][1].top)
      return [r.status, r.body.code]
    }
    for (const value of others) expect(await tryIt(value), value).toEqual([403, 'captcha_required'])
    expect(saved('votes')).toBe(2)
    expect(await tryIt(good)).toEqual([200, undefined])
    vi.setSystemTime(Date.now() + 86_401_000)
    expect(await tryIt(good)).toEqual([403, 'captcha_required'])
  })

  it('an expired visit does the human check again, then carries on', async () => {
    const who = new Visitor()
    const start = await who.open(FEATURED)
    const items = itemsOf(start)
    await play(who, FEATURED, new Sheet(items), mixed, [['left', 0, 0], ['left', 0, 1]])
    site.sql('UPDATE sessions SET expires_at = ?', Math.floor(Date.now() / 1000) - 1)
    const old = new Map(who.cookies), votes = saved('votes')
    // Reloading still shows what was picked.
    const kept = new Sheet(items)
    for (const i of [0, 1]) kept.mark('left', 0, i, start.left[0][i][mixed('left', 0, i) ? 'bottom' : 'top']!.name)
    expect(seen(await who.open(FEATURED))).toEqual(drawn(kept))

    const winner = start.right[0][0].top
    const asked = await who.pick(FEATURED, 'right', 0, 0, winner)
    expect(asked.status).toBe(403)
    expect(asked.body.code).toBe('captcha_required')
    expect(saved('votes')).toBe(votes)
    expect(seen(await who.open(FEATURED))).toEqual(drawn(kept))

    const again = await who.pick(FEATURED, 'right', 0, 0, winner, { turnstileToken: HUMAN })
    expect(again.status).toBe(200)
    expect(who.cookies.get('rw_session')).not.toBe(old.get('rw_session'))
    expect(who.cookies.get('rw_verified')).not.toBe(old.get('rw_verified'))

    // The new visit plays on to a champion without being asked again.
    const checks = site.checks()
    const sheet = new Sheet(items)
    sheet.mark('right', 0, 0, winner!.name)
    const end = await play(who, FEATURED, sheet, mixed, sheet.matchups().filter(([s, r, i]) => !(s === 'right' && r === 0 && i === 0)))
    expect(await who.open(FEATURED)).toEqual(end)
    expect(site.checks()).toBe(checks)
  })

  it('the human check gets the site’s secret, the visitor’s answer and their address, by the names it reads', async () => {
    // The address is the one Cloudflare gives, whatever other headers say.
    const other = '198.51.100.9'
    const who = new Visitor('203.0.113.7', { 'X-Forwarded-For': other, 'X-Real-IP': other, 'True-Client-IP': other, Forwarded: `for=${other}` })
    await made(who, names(8))
    const { top } = (await who.open(FEATURED)).left[0][0]
    expect((await who.pick(FEATURED, 'left', 0, 0, top)).status).toBe(200)
    expect((await new Visitor('2001:db8::7').create(names(8), { turnstileToken: 'wrong' })).status).toBe(403)
    const question = { secret: SECRET, response: HUMAN, remoteip: '203.0.113.7' }
    expect(site.asked).toEqual([question, question, { secret: SECRET, response: 'wrong', remoteip: '2001:db8::7' }])
  })

  it.each(['error', 'unreachable'] as const)('nothing is saved while the human check gives no answer (%s)', async state => {
    const who = new Visitor()
    const brackets = saved('brackets')
    const { top } = (await who.open(FEATURED)).left[0][0]
    site.humanCheck(state)
    expect((await who.create(names(8))).status).toBeGreaterThanOrEqual(400)
    expect((await who.pick(FEATURED, 'left', 0, 0, top)).status).toBeGreaterThanOrEqual(400)
    expect(site.checks()).toBe(2)
    expect(who.cookies.size).toBe(0)
    expect([saved('brackets'), saved('votes')]).toEqual([brackets, 0])
    // Once it answers again, the same visitor can go on.
    site.humanCheck('works')
    expect((await who.pick(FEATURED, 'left', 0, 0, top)).status).toBe(200)
    await made(who, names(8))
  })

  it('a failed human check creates nothing and saves no pick', async () => {
    const who = new Visitor()
    const brackets = saved('brackets')
    for (const turnstileToken of ['wrong', undefined]) {
      expect((await who.create(names(8), { turnstileToken })).status).toBe(403)
      const { top } = (await who.open(FEATURED)).left[0][0]
      const r = await who.pick(FEATURED, 'left', 0, 0, top, { turnstileToken })
      expect(r.status).toBe(403)
      expect(r.body.code).toBe(turnstileToken ? 'captcha_failed' : 'captcha_required')
    }
    expect(who.cookies.size).toBe(0)
    expect([saved('brackets'), saved('votes')]).toEqual([brackets, 0])
  })
})

describe('odd and repeated picks', () => {
  it('the same pick twice changes nothing', async () => {
    const who = new Visitor()
    const { top } = (await who.open(FEATURED)).left[0][0]
    const once = await who.pick(FEATURED, 'left', 0, 0, top)
    const twice = await who.pick(FEATURED, 'left', 0, 0, top)
    expect(twice.status).toBe(200)
    // The first pick starts the visit, so only the second comes from a visitor the site knows.
    expect(once.body).toHaveProperty('newVisitor', true)
    expect(twice.body).toEqual({ ...once.body, newVisitor: false })
    expect(await who.open(FEATURED)).toEqual(once.body.bracket)
    expect(saved('votes')).toBe(1)
  })

  // On a featured bracket a later pick stands while its item is still in; on a shared copy it is asked again.
  it.each(['featured', 'made'])('changing an earlier pick updates the next round (%s)', async kind => {
    const who = new Visitor()
    const id = kind === 'made' ? (await made(who, names(8))).id : FEATURED
    const start = await who.open(id)
    const { top: a, bottom: b } = start.left[0][0], { top: c } = start.left[0][1]
    const choose = async (round: number, i: number, team: Team | null) => {
      const r = await who.pick(id, 'left', round, i, team)
      expect(r.status).toBe(200)
      const page = await who.open(id)
      expect(page).toEqual(r.body.bracket)
      return page
    }
    await choose(0, 0, a)
    await choose(0, 1, c)
    await choose(1, 0, c)
    let page = await choose(0, 0, b)
    expect(slot(page.left[0][0]).winner).toBe(b!.name)
    expect(slot(page.left[1][0])).toEqual({ top: b!.name, bottom: c!.name, winner: kind === 'made' ? null : c!.name })

    page = await choose(1, 0, b)
    expect([slot(page.left[1][0]).winner, page.finals.top!.name]).toEqual([b!.name, b!.name])
    // Now the item picked in the next round is the one that goes out.
    page = await choose(0, 0, a)
    expect(slot(page.left[1][0])).toEqual({ top: a!.name, bottom: c!.name, winner: null })
  })

  it.each(['featured', 'made'])('changing a first pick opens every later round it led to (%s)', async kind => {
    const who = new Visitor()
    const { id } = await made(who, names(32))
    if (kind === 'featured') site.sql("UPDATE brackets SET owner_session = 'featured' WHERE id = ?", id)
    // Snack 1 wins its side's first three rounds, so it waits in the fourth.
    const sheet = new Sheet(names(32)), first: Taste = () => false
    await play(who, id, sheet, first, sheet.matchups().filter(([side, round]) => side === 'left' && round < 3))
    expect(sheet.left[3][0].top).toBe('Snack 1')

    const other = (await who.open(id)).left[0][0].bottom
    expect((await who.pick(id, 'left', 0, 0, other)).status).toBe(200)
    // The same picks, had Snack 2 won the first one and the matchups after it still been open.
    const now = new Sheet(names(32))
    for (const [side, round, i] of now.matchups().filter(([s, r, n]) => s === 'left' && r < 3 && (r === 0 || n > 0))) {
      const { top, bottom } = now.at(side, round, i)
      now.mark(side, round, i, (round === 0 && i === 0 ? bottom : top)!)
    }
    expect(seen(await who.open(id))).toEqual(drawn(now))
  })

  it.each(['featured', 'made'])('a champion doesn’t outlast a change to the picks that led to it (%s)', async kind => {
    const who = new Visitor()
    const id = kind === 'made' ? (await made(who, names(16))).id : FEATURED
    const start = await who.open(id)
    const sheet = new Sheet(itemsOf(start))
    // The right side wins the final; then the left side's finalist goes out in the first round.
    await play(who, id, sheet, side => side === 'finals')
    expect(sheet.champion).toBe(start.right[0][0].top!.name)
    expect((await who.pick(id, 'left', 0, 0, start.left[0][0].bottom)).status).toBe(200)
    const page = await who.open(id)
    expect([page.champion, page.finals.winner]).toEqual([null, null])
  })

  it('changing the final changes the champion', async () => {
    const who = new Visitor()
    const end = await play(who, FEATURED, new Sheet(itemsOf(await who.open(FEATURED))), mixed)
    const other = end.champion!.id === end.finals.top!.id ? end.finals.bottom : end.finals.top
    await who.pick(FEATURED, 'finals', 0, 0, other)
    expect((await who.open(FEATURED)).champion).toEqual(other)
  })

  it.each(['featured', 'made'])('refuses picks that don’t fit and keeps the bracket as it was (%s)', async kind => {
    const who = new Visitor()
    const id = kind === 'made' ? (await made(who, names(8))).id : FEATURED
    const start = await who.open(id)
    const { top: a } = start.left[0][0], { top: c } = start.left[0][1]
    await who.pick(id, 'left', 0, 0, a)
    const before = await who.open(id)
    const odd: [string, unknown, unknown, unknown, unknown][] = [
      ['an item from another matchup', 'left', 0, 0, c],
      ['an item from the other side', 'left', 0, 0, start.right[0][0].top],
      ['a matchup waiting for its second item', 'left', 1, 0, a],
      ['the final before it is ready', 'finals', 0, 0, a],
      ['a second final', 'finals', 1, 0, a],
      ['a round that isn’t there', 'left', 9, 0, a],
      ['a matchup that isn’t there', 'left', 0, 9, a],
      ['a negative matchup', 'left', 0, -1, a],
      ['half a round', 'left', 0.5, 0, a],
      ['a round in words', 'left', '0', 0, a],
      ['no matchup', 'left', 0, undefined, a],
      ['a side that isn’t there', 'middle', 0, 0, a],
      ['no side', undefined, 0, 0, a],
      ['no winner', 'left', 0, 1, null],
      ['a winner with no id', 'left', 0, 1, { name: c!.name }],
      ['a made-up item', 'left', 0, 1, { id: 'nobody', name: 'Nobody', seed: 1 }],
    ]
    for (const [what, side, round, i, winner] of odd) {
      const r = await who.pick(id, side, round, i, winner)
      expect(r.status, what).toBe(400)
      expect(r.body.error, what).toEqual(expect.any(String))
    }
    for (const body of ['', '{', 'null', '[]']) {
      expect((await who.call('PUT', `/api/brackets/${id}`, body)).status, JSON.stringify(body)).toBe(400)
    }
    expect(await who.open(id)).toEqual(before)
    expect(saved('votes')).toBe(1)
  })

  it('shows the bracket’s own item name, whatever name the pick carried', async () => {
    const who = new Visitor()
    const { id } = await made(who, names(8))
    const { top } = (await who.open(id)).left[0][0]
    expect((await who.pick(id, 'left', 0, 0, { ...top, name: 'Something else' })).status).toBe(200)
    expect((await who.open(id)).left[1][0].top).toEqual(top)
  })
})

describe('a bracket that doesn’t exist', () => {
  it('answers 404 to opening, picking and reporting, and saves nothing', async () => {
    const who = new Visitor()
    const { top } = (await who.open(FEATURED)).left[0][0]
    const answers = [
      await who.call('GET', '/api/brackets/nothing-here'),
      await who.pick('nothing-here', 'left', 0, 0, top),
      await who.call('POST', '/api/brackets/nothing-here/report', { reason: 'spam' }),
    ]
    for (const r of answers) expect([r.status, r.body.error]).toEqual([404, 'Not found'])
    expect([saved('votes'), saved('reports')]).toEqual([0, 0])
  })
})

describe('limits', () => {
  const at = (time: string) => vi.useFakeTimers({ toFake: ['Date'], now: new Date(time) })
  const later = (seconds: number) => vi.setSystemTime(Date.now() + seconds * 1000)

  it('refuses a bracket that isn’t filled in properly, and creates nothing', async () => {
    const brackets = saved('brackets')
    const wrong: [string, string[], object][] = [
      ['one item short', names(7), { size: 8 }],
      ['one item too many', names(9), { size: 8 }],
      ['an empty item', [...names(7), '  '], {}],
      ['an item over 80 letters', [...names(7), 'x'.repeat(81)], {}],
      ['a size that isn’t offered', names(12), {}],
      ['a one-letter title', names(8), { title: ' a ' }],
      ['a title over 120 letters', names(8), { title: 'x'.repeat(121) }],
      ['a category that isn’t offered', names(8), { category: 'Nope' }],
    ]
    for (const [what, items, more] of wrong) expect((await new Visitor().create(items, more)).status, what).toBe(400)
    expect((await new Visitor().create(names(8), { note: 'x'.repeat(33_000) })).status).toBe(413)
    expect(saved('brackets')).toBe(brackets)
  })

  it('takes the longest title and items', async () => {
    const who = new Visitor()
    const items = names(64).map(n => n.padEnd(80, '.'))
    const r = await who.create(items, { title: 'T'.repeat(120) })
    expect(r.status).toBe(201)
    const page = await who.open(r.body.shareToken as string)
    expect(itemsOf(page)).toEqual(items)
    expect(page.title).toBe('T'.repeat(120))
  })

  it('ten new brackets a minute from one place, then a wait', async () => {
    at('2027-02-01T12:00:00Z')
    const who = new Visitor(), brackets = saved('brackets') as number
    for (let i = 0; i < 10; i++) await made(who, names(8))
    expect((await who.create(names(8))).status).toBe(429)
    expect(saved('brackets')).toBe(brackets + 10)
    await made(new Visitor(), names(8)) // someone else isn't held up
    later(61)
    await made(who, names(8))
  })

  it('120 picks a minute from one visitor, then a wait, with nothing lost', async () => {
    at('2027-02-01T12:00:00Z')
    const who = new Visitor()
    const { top, bottom } = (await who.open(FEATURED)).left[0][0]
    // The first pick starts the visit; 120 more fit in the minute.
    for (let i = 0; i <= 120; i++) expect((await who.pick(FEATURED, 'left', 0, 0, top)).status).toBe(200)
    later(20)
    const held = await who.pick(FEATURED, 'left', 0, 0, bottom)
    expect(held.status).toBe(429)
    expect([held.headers.get('Retry-After'), held.body.retryAfter]).toEqual(['40', 40])
    expect((await who.open(FEATURED)).left[0][0].winner).toEqual(top)
    later(41)
    expect((await who.pick(FEATURED, 'left', 0, 0, bottom)).status).toBe(200)
    expect((await who.open(FEATURED)).left[0][0].winner).toEqual(bottom)
  })

  it('600 picks a minute from one place, and other places aren’t held up', async () => {
    at('2027-02-01T12:00:00Z')
    const { top } = (await new Visitor().open(FEATURED)).left[0][0]
    for (let n = 0; n < 6; n++) {
      const friend = new Visitor('10.9.9.9')
      for (let i = 0; i < 100; i++) expect((await friend.pick(FEATURED, 'left', 0, 0, top)).status).toBe(200)
    }
    expect((await new Visitor('10.9.9.9').pick(FEATURED, 'left', 0, 0, top)).status).toBe(429)
    expect((await new Visitor().pick(FEATURED, 'left', 0, 0, top)).status).toBe(200)
  })

  it('takes a report with a listed reason and refuses any other', async () => {
    const report = (body: unknown) => new Visitor().call('POST', `/api/brackets/${FEATURED}/report`, body)
    for (const body of [{ reason: 'boring' }, { reason: '' }, { reason: ['spam'] }, { reason: null }, {}, 'null', '{']) {
      expect((await report(body)).status, JSON.stringify(body)).toBe(400)
    }
    expect(saved('reports')).toBe(0)
    const reasons = ['spam', 'hate', 'harassment', 'other']
    for (const reason of reasons) expect((await report({ reason })).status, reason).toBe(200)
    expect(site.sql('SELECT reason FROM reports').map(r => r.reason).sort()).toEqual([...reasons].sort())
  })

  it('ten reports a minute from one place, then a wait', async () => {
    at('2027-02-01T12:00:00Z')
    const who = new Visitor()
    const report = (key: string) => who.call('POST', `/api/brackets/${key}/report`, { reason: 'other' })
    for (let i = 0; i < 10; i++) expect((await report(FEATURED)).status).toBe(200)
    later(20)
    const held = await report(FEATURED)
    expect([held.status, held.headers.get('Retry-After')]).toEqual([429, '40'])
    expect((await new Visitor().call('POST', `/api/brackets/${FEATURED}/report`, { reason: 'other' })).status).toBe(200)
    later(41)
    expect((await report(FEATURED)).status).toBe(200)
  })

  it('a second report from the same network or the same visitor isn’t counted', async () => {
    const report = async (who: Visitor) => (await who.call('POST', `/api/brackets/${FEATURED}/report`, { reason: 'spam' })).body
    const one = new Visitor('10.7.7.7')
    expect(await report(one)).toEqual({ ok: true })
    // Someone else at the same address, who has no cookie.
    expect(await report(new Visitor('10.7.7.7'))).toEqual({ ok: true, duplicate: true })
    // The first visitor, now somewhere else.
    const moved = new Visitor('10.8.8.8')
    moved.cookies = new Map(one.cookies)
    expect(await report(moved)).toEqual({ ok: true, duplicate: true })
    expect(saved('reports')).toBe(1)
    // IPv6 addresses of one site count as one network.
    expect(await report(new Visitor('2001:db8:1:1::1'))).toEqual({ ok: true })
    expect(await report(new Visitor('2001:db8:1:2::1'))).toEqual({ ok: true, duplicate: true })
    expect(await report(new Visitor('2001:db8:2:1::1'))).toEqual({ ok: true })
    expect(saved('reports')).toBe(3)
  })

  it('five people reporting a bracket takes it off the list; one person counts once', async () => {
    const maker = new Visitor(), { id, shareToken } = await made(maker, names(8))
    const sheet = new Sheet(names(8))
    await play(maker, id, sheet, mixed, sheet.matchups().slice(0, 2))
    const listed = async () => (await new Visitor().list()).some(b => b.id === id)
    const report = (who: Visitor) => who.call('POST', `/api/brackets/${id}/report`, { reason: 'spam' })
    const one = new Visitor()
    for (let i = 0; i < 6; i++) expect((await report(one)).status).toBe(200)
    for (let i = 0; i < 3; i++) await report(new Visitor())
    expect(saved('reports')).toBe(4)
    expect(await listed()).toBe(true)
    await report(new Visitor())
    expect(await listed()).toBe(false)
    // Its address still opens it, for its maker and for anyone else, and it plays on.
    for (const who of [maker, new Visitor()]) {
      for (const key of [id, shareToken]) expect(seen(await who.open(key))).toEqual(drawn(sheet))
    }
    await play(maker, id, sheet, mixed, sheet.matchups().slice(2))
  })
})
