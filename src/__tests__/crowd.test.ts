import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createBracket, replayPicks, type StoredPick } from '@/lib/bracket'
import { MAX_VOTES, MIN_SAMPLE, headToHead, percent, summarizeVotes, type CrowdStats, type CrowdVote } from '@/lib/crowd'
import CrowdPanel from '@/components/CrowdPanel'

const h = vi.hoisted(() => ({ env: {} as Record<string, unknown> }))
vi.mock('@cloudflare/next-on-pages', () => ({ getRequestContext: () => ({ env: h.env }) }))

const base = createBracket('T', 'x', 8, ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'])
// ids: L-t0..L-t3 = a..d, R-t0..R-t3 = e..h

const vote = (session: string, side: string, round: number, match_idx: number, winner_id: string): CrowdVote =>
  ({ session, side, round, match_idx, winner_id })

/** A finished 8-team bracket: a beats b then c; e beats f then g; `champ` wins the final. */
const finish = (s: string, champ: 'L-t0' | 'R-t0' = 'L-t0') => [
  vote(s, 'finals', 0, 0, champ),
  vote(s, 'left', 0, 0, 'L-t0'), vote(s, 'left', 0, 1, 'L-t2'), vote(s, 'left', 1, 0, 'L-t0'),
  vote(s, 'right', 0, 0, 'R-t0'), vote(s, 'right', 0, 1, 'R-t2'), vote(s, 'right', 1, 0, 'R-t0'),
]
const people = (n: number, champ?: 'L-t0' | 'R-t0', from = 0) =>
  Array.from({ length: n }, (_, i) => finish(`s${String(from + i).padStart(5, '0')}`, champ)).flat()
const decided = replayPicks(base, finish('me'))

describe('summarizeVotes', () => {
  it('reports nothing but a zero count when there are no votes', () => {
    expect(summarizeVotes(base, [])).toEqual({ finished: 0, sampled: false, champions: null, pairs: [] })
  })
  it('holds back every figure one person short of the minimum', () => {
    expect(summarizeVotes(base, people(MIN_SAMPLE - 1))).toEqual({ finished: MIN_SAMPLE - 1, sampled: false, champions: null, pairs: [] })
  })
  it('gives champion and matchup counts at the minimum', () => {
    const s = summarizeVotes(base, [...people(7), ...people(3, 'R-t0', 7)])
    expect(s.finished).toBe(10)
    expect(s.champions).toEqual([{ id: 'L-t0', count: 7 }, { id: 'R-t0', count: 3 }])
    expect(headToHead(s, 'L-t0', 'R-t0')).toEqual({ wins: 7, total: 10 })
    expect(headToHead(s, 'R-t0', 'L-t0')).toEqual({ wins: 3, total: 10 })
    expect(headToHead(s, 'L-t0', 'L-t3')).toBeNull()
  })
  it('counts a matchup by who actually met, not by position', () => {
    // Half the visitors send c through, half d: a-c and a-d each have 10 people.
    const rows = Array.from({ length: 20 }, (_, i) => [
      vote(`s${i}`, 'left', 0, 0, 'L-t0'), vote(`s${i}`, 'left', 0, 1, i % 2 ? 'L-t2' : 'L-t3'), vote(`s${i}`, 'left', 1, 0, 'L-t0'),
    ]).flat()
    const s = summarizeVotes(base, rows)
    expect(headToHead(s, 'L-t0', 'L-t2')).toEqual({ wins: 10, total: 10 })
    expect(headToHead(s, 'L-t0', 'L-t3')).toEqual({ wins: 10, total: 10 })
    expect(s.finished).toBe(0)
    expect(s.champions).toBeNull()
  })
  it('ignores later picks that no longer fit, exactly as the bracket page does', () => {
    // Everyone went back and sent b through instead of a; the old picks for a stay stored.
    const rows = people(10).map(v => v.side === 'left' && v.round === 0 && v.match_idx === 0 ? { ...v, winner_id: 'L-t1' } : v)
    expect(replayPicks(base, rows.slice(0, 7) as StoredPick[]).champion).toBeNull()
    const s = summarizeVotes(base, rows)
    expect(s.finished).toBe(0)
    expect(headToHead(s, 'L-t1', 'L-t0')).toEqual({ wins: 10, total: 10 })
    expect(headToHead(s, 'L-t0', 'L-t2')).toBeNull()
  })
  it('counts only picks for a match the bracket has, as the bracket page does', () => {
    // A finished bracket for L-t0, plus rows for matches an 8-team bracket doesn't have.
    const rows = Array.from({ length: 10 }, (_, i) => [
      ...finish(`s${i}`), vote(`s${i}`, 'finals', 1, 0, 'R-t0'), vote(`s${i}`, 'finals', 0, 1, 'R-t0'), vote(`s${i}`, 'left', 2, 0, 'L-t2'),
    ]).flat()
    expect(replayPicks(base, rows.slice(0, 10) as StoredPick[]).champion?.id).toBe('L-t0')
    expect(summarizeVotes(base, rows)).toEqual(summarizeVotes(base, Array.from({ length: 10 }, (_, i) => finish(`s${i}`)).flat()))
  })
  it('agrees with replayPicks on random, partly stale votes', () => {
    const ids = [...base.left[0], ...base.right[0]].flatMap(m => [m.top!.id, m.bottom!.id])
    let seed = 7
    const rnd = (n: number) => Math.floor((seed = (seed * 16807) % 2147483647) / 2147483647 * n)
    const all: CrowdVote[] = []
    const champs = new Map<string, number>()
    for (let i = 0; i < 400; i++) {
      const mine = finish(`p${String(i).padStart(3, '0')}`).map(v =>
        rnd(4) === 0 ? { ...v, winner_id: v.side === 'finals' ? ids[rnd(8)] : ids[(v.side === 'right' ? 4 : 0) + rnd(4)] } : v)
      all.push(...mine)
      const c = replayPicks(base, mine).champion
      if (c) champs.set(c.id, (champs.get(c.id) ?? 0) + 1)
    }
    const s = summarizeVotes(base, all)
    expect(s.finished).toBeGreaterThan(MIN_SAMPLE)
    expect(new Map(s.champions!.map(c => [c.id, c.count]))).toEqual(champs)
  })
  it('drops the visitor cut off by the row limit and says the result is a sample', () => {
    const rows = people(Math.ceil((MAX_VOTES + 1) / 7)).slice(0, MAX_VOTES + 1)
    const s = summarizeVotes(base, rows)
    expect(s.sampled).toBe(true)
    expect(s.finished).toBe(Math.floor(MAX_VOTES / 7))
  })
})

describe('percent', () => {
  it('never rounds a split result to 0% or 100%', () => {
    expect(percent(199, 200)).toBe(99)
    expect(percent(1, 500)).toBe(1)
    expect(percent(0, 10)).toBe(0)
    expect(percent(10, 10)).toBe(100)
    expect(percent(7, 10)).toBe(70)
  })
})

describe('CrowdPanel', () => {
  const render = (stats: CrowdStats) => renderToStaticMarkup(createElement(CrowdPanel, { bracket: decided, stats }))
  it('shows a plain note and no percentage below the minimum', () => {
    for (const n of [0, 1, 9]) {
      const html = render(summarizeVotes(base, people(n)))
      expect(html).toContain('Crowd stats appear once 10 people finish this bracket')
      expect(html).toContain(`${n} so far`)
      expect(html.replace(/style="[^"]*"/g, '')).not.toContain('%')
    }
  })
  it('shows champion share and head-to-head rates with their sample size', () => {
    const html = render(summarizeVotes(base, [...people(7), ...people(3, 'R-t0', 7)]))
    expect(html).toContain('10 finished brackets')
    expect(html).toContain('70%')
    expect(html).toContain('30%')
    expect(html).toContain('a over e')
    expect(html).toContain('7 of 10')
  })
  it('keeps this bracket’s champion in the list when the crowd rarely picks it', () => {
    const champions = ['L-t1', 'L-t2', 'L-t3', 'R-t0', 'R-t1'].map(id => ({ id, count: 4 }))
    const html = render({ finished: 21, sampled: false, champions: [...champions, { id: 'L-t0', count: 1 }], pairs: [] })
    expect(html).toMatch(/data-champion="L-t0"/)
  })
})

describe('GET ?crowd=1', () => {
  const calls: string[] = []
  const db = (owner: string, votes: CrowdVote[]) => ({
    prepare: (sql: string) => ({
      bind: () => ({
        first: async () => ({ id: 'b1', owner_session: owner, data: JSON.stringify(base) }),
        all: async () => { calls.push(sql); return { results: votes } },
      }),
    }),
  })
  let GET: (req: Request, ctx: { params: Promise<{ id: string }> }) => Promise<Response>
  const get = async () => (await GET(new Request('https://x.test/api/brackets/b1?crowd=1'), { params: Promise.resolve({ id: 'b1' }) })).json() as Promise<{ crowd: CrowdStats }>
  beforeEach(async () => {
    vi.resetModules()
    calls.length = 0
    ;({ GET } = await import('../../app/api/brackets/[id]/route'))
  })
  it('returns totals only, never a session', async () => {
    h.env.DB = db('featured', people(12))
    const body = await get()
    expect(body.crowd.finished).toBe(12)
    expect(JSON.stringify(body)).not.toMatch(/session|s0000/)
  })
  it('reads the votes once for repeated requests, with a row limit', async () => {
    h.env.DB = db('featured', people(12))
    await Promise.all([get(), get()])
    await get()
    expect(calls).toHaveLength(1)
    expect(calls[0]).toMatch(/LIMIT/)
  })
  it('tries again after a failed read', async () => {
    const good = db('featured', people(12))
    h.env.DB = { prepare: (sql: string) => sql.includes('FROM votes') ? { bind: () => ({ all: async () => { throw new Error('x') } }) } : good.prepare(sql) }
    await expect(get()).rejects.toThrow()
    h.env.DB = good
    expect((await get()).crowd.finished).toBe(12)
  })
  it('has no crowd stats for a bracket everyone fills in together', async () => {
    h.env.DB = db('someone', people(12))
    expect(await get()).toEqual({ crowd: null })
    expect(calls).toHaveLength(0)
  })
})
