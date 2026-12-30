import { beforeEach, describe, expect, it, vi } from 'vitest'
import { advanceTeam, createBracket, replayPicks, type StoredPick } from '@/lib/bracket'
import type { BracketData, BracketSize } from '@/lib/types'

const h = vi.hoisted(() => ({ env: {} as Record<string, unknown> }))
vi.mock('@cloudflare/next-on-pages', () => ({ getRequestContext: () => ({ env: h.env }) }))

const make = (size: BracketSize) => createBracket('T', 'x', size, Array.from({ length: size }, (_, i) => `Item ${i}`))
type Side = 'left' | 'right' | 'finals'

/** Every match the bracket has, earliest first. */
function positions(b: BracketData): [Side, number, number][] {
  const sides = (['left', 'right'] as const).flatMap(side =>
    b[side].flatMap((round, r) => round.map((_, i) => [side, r, i] as [Side, number, number])))
  return [...sides, ['finals', 0, 0]]
}
const at = (b: BracketData, side: Side, round: number, i: number) => side === 'finals' ? b.finals : b[side][round][i]
/** The top team wins every match. */
const complete = (b: BracketData) => positions(b).reduce((acc, [s, r, i]) => advanceTeam(acc, s, r, i, at(acc, s, r, i).top!), b)

/** A database with one bracket that keeps the votes and bracket rows written to it. */
function fakeDb(bracket: BracketData, owner: string, votes: StoredPick[] = []) {
  const row = { id: 'b1', owner_session: owner, title: 'T', category: 'x', size: bracket.size, data: JSON.stringify(bracket), is_public: 1, share_token: 'tok', created_at: 1, updated_at: 1 }
  return {
    votes, row,
    prepare: (sql: string) => ({
      bind: (...a: unknown[]) => ({
        first: async () => sql.includes('FROM sessions') ? { token: a[0] } : sql.includes('FROM brackets') ? row : null,
        all: async () => ({ results: votes }),
        run: async () => {
          if (sql.startsWith('UPDATE brackets')) row.data = a[0] as string
          if (!sql.startsWith('INSERT INTO votes')) return {}
          const [, , side, round, match_idx, winner_id] = a as [string, string, string, number, number, string]
          const same = votes.find(v => v.side === side && v.round === round && v.match_idx === match_idx)
          if (same) same.winner_id = winner_id
          else votes.push({ side, round, match_idx, winner_id })
          return {}
        },
        // Saving a bracket answers with the row it saved.
        ...(sql.startsWith('UPDATE brackets') ? { first: async () => { row.data = a[0] as string; return { id: row.id } } } : {}),
      }),
    }),
  }
}

let PUT: (req: Request, ctx: { params: Promise<{ id: string }> }) => Promise<Response>
const pick = (side: unknown, round: unknown, matchIdx: unknown, winner: unknown) =>
  PUT(new Request('https://x.test/api/brackets/b1', {
    method: 'PUT',
    headers: { 'content-type': 'application/json', cookie: 'rw_session=s1' },
    body: JSON.stringify({ side, round, matchIdx, winner }),
  }), { params: Promise.resolve({ id: 'b1' }) })

beforeEach(async () => {
  vi.resetModules()
  delete h.env.TURNSTILE_SECRET_KEY
  ;({ PUT } = await import('../../app/api/brackets/[id]/route'))
})

describe.each([8, 16, 32, 64] as BracketSize[])('pick positions in a %i-team bracket', size => {
  const base = make(size)
  const full = complete(base)

  it('every match can be picked through to a champion', () => {
    expect(positions(base)).toHaveLength(size - 1)
    expect(full.champion?.id).toBe('L-t0')
  })

  it('a position the bracket does not have changes nothing', () => {
    const rounds = Math.log2(size) - 1
    for (const side of ['left', 'right', 'finals'] as const) {
      const top = side === 'finals' ? full.finals.top! : full[side][0][0].top!
      for (const [r, i] of [[-1, 0], [0, -1], [0.5, 0], [0, 0.5], [rounds, 0], [99, 0], [0, 99], [NaN, 0]]) {
        expect(advanceTeam(full, side, r, i, top)).toBe(full)
      }
    }
    for (const [r, i] of [[1, 0], [0, 1], [1, 1]]) expect(advanceTeam(full, 'finals', r, i, full.finals.bottom!)).toBe(full)
    // One past the last match of each round.
    for (const side of ['left', 'right'] as const) {
      full[side].forEach((round, r) => expect(advanceTeam(full, side, r, round.length, round[0].top!)).toBe(full))
    }
  })
})

describe('pick route', () => {
  const base = make(8)
  const full = complete(base)
  const saved = positions(base).map(([side, round, match_idx]): StoredPick =>
    ({ side, round, match_idx, winner_id: at(full, side, round, match_idx).winner!.id }))

  it.each(['featured', 'someone'])('stores one vote per match for a whole bracket (owner: %s)', async owner => {
    const db = fakeDb(base, owner)
    h.env.DB = db
    let now = base
    for (const [side, round, i] of positions(base)) {
      const res = await pick(side, round, i, at(now, side, round, i).top)
      expect(res.status).toBe(200)
      now = ((await res.json()) as { bracket: BracketData }).bracket
    }
    expect(now.champion?.id).toBe('L-t0')
    expect(db.votes).toEqual(saved)
  })

  it.each(['featured', 'someone'])('answers 400 and stores nothing for a match the bracket does not have (owner: %s)', async owner => {
    const db = fakeDb(owner === 'featured' ? base : full, owner, structuredClone(saved))
    h.env.DB = db
    const before = db.row.data
    for (const [side, r, i] of [['finals', 1, 0], ['finals', 0, 1], ['finals', -1, 0], ['finals', 0.5, 0], ['finals', 1e9, 0], ['left', 2, 0], ['left', 0, 2], ['right', 1, 1], ['right', -1, 0]] as [Side, number, number][]) {
      const team = side === 'finals' ? full.finals.bottom : full[side][0][0].top
      expect((await pick(side, r, i, team)).status).toBe(400)
    }
    for (const [r, i] of [['0', 0], [0, '0'], [null, 0], [0, undefined], [[0], 0], [true, 0]]) {
      expect((await pick('finals', r, i, full.finals.bottom)).status).toBe(400)
    }
    expect(db.votes).toEqual(saved)
    expect(db.row.data).toBe(before)
  })

  it('a saved bracket still loads and its final can still be changed', async () => {
    expect(replayPicks(base, saved)).toEqual(full)
    const db = fakeDb(base, 'featured', structuredClone(saved))
    h.env.DB = db
    const res = await pick('finals', 0, 0, full.finals.bottom)
    expect(((await res.json()) as { bracket: BracketData }).bracket.champion?.id).toBe('R-t0')
    expect(db.votes).toHaveLength(saved.length)
  })
})
