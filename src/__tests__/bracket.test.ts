import { describe, it, expect } from 'vitest'
import { createBracket, advanceTeam, bracketProgress } from '../lib/bracket'
import type { BracketSize, BracketData, Team } from '../lib/types'

function items(n: number) {
  return Array.from({ length: n }, (_, i) => `Team ${i + 1}`)
}

function teamAt(b: BracketData, side: 'left' | 'right', round: number, matchIdx: number, slot: 'top' | 'bottom'): Team | null {
  return side === 'left' ? b.left[round][matchIdx][slot] : b.right[round][matchIdx][slot]
}

describe('createBracket', () => {
  const SIZES: BracketSize[] = [8, 16, 32, 64]

  SIZES.forEach(size => {
    it(`size ${size}: correct structure`, () => {
      const b = createBracket('Test', 'Other', size, items(size))
      expect(b.size).toBe(size)
      expect(b.champion).toBeNull()
      expect(b.finals.winner).toBeNull()

      const half = size / 2
      const rounds = Math.log2(size) - 1

      // Left side: rounds.length should equal log2(size) - 1
      expect(b.left.length).toBe(rounds)
      expect(b.right.length).toBe(rounds)

      // Round 0: half/2 matches, each with top+bottom filled
      expect(b.left[0].length).toBe(half / 2)
      expect(b.right[0].length).toBe(half / 2)
      b.left[0].forEach(m => {
        expect(m.top).not.toBeNull()
        expect(m.bottom).not.toBeNull()
        expect(m.winner).toBeNull()
      })

      // Later rounds: empty slots
      if (b.left.length > 1) {
        b.left[1].forEach(m => {
          expect(m.winner).toBeNull()
        })
      }
    })

    it(`size ${size}: seeding uses all items`, () => {
      const names = items(size)
      const b = createBracket('Test', 'Other', size, names)
      const got: string[] = []
      b.left[0].forEach(m => {
        if (m.top) got.push(m.top.name)
        if (m.bottom) got.push(m.bottom.name)
      })
      b.right[0].forEach(m => {
        if (m.top) got.push(m.top.name)
        if (m.bottom) got.push(m.bottom.name)
      })
      expect(got.sort()).toEqual(names.sort())
    })
  })
})

describe('advanceTeam', () => {
  it('records winner and advances to next round', () => {
    const b = createBracket('Test', 'Other', 8, items(8))
    const winner = b.left[0][0].top!
    const b2 = advanceTeam(b, 'left', 0, 0, winner)
    expect(b2.left[0][0].winner).toEqual(winner)
    // Winner should appear as top/bottom of next match
    expect(b2.left[1][0].top).toEqual(winner)
  })

  it('clearDownstream nulls next-round slot on repick', () => {
    let b = createBracket('Test', 'Other', 8, items(8))
    const w1 = b.left[0][0].top!
    const w2 = b.left[0][0].bottom!
    b = advanceTeam(b, 'left', 0, 0, w1)
    // Advance round 1 too
    b = advanceTeam(b, 'left', 0, 1, b.left[0][1].top!)
    b = advanceTeam(b, 'left', 1, 0, b.left[1][0].top!)
    // Now repick round 0 match 0 with the other team
    b = advanceTeam(b, 'left', 0, 0, w2)
    // Round 1 match 0 winner should be cleared
    expect(b.left[1][0].winner).toBeNull()
  })

  it('advances winner to finals when last left round', () => {
    // 8-team: 2 left rounds (0 and 1). Round 1 has 1 match; winner goes to finals.top
    let b = createBracket('Test', 'Other', 8, items(8))
    b = advanceTeam(b, 'left', 0, 0, b.left[0][0].top!)
    b = advanceTeam(b, 'left', 0, 1, b.left[0][1].top!)
    b = advanceTeam(b, 'left', 1, 0, b.left[1][0].top!)
    expect(b.finals.top).not.toBeNull()
    expect(b.finals.winner).toBeNull()
  })

  it('advances winner to finals when last right round', () => {
    let b = createBracket('Test', 'Other', 8, items(8))
    b = advanceTeam(b, 'right', 0, 0, b.right[0][0].top!)
    b = advanceTeam(b, 'right', 0, 1, b.right[0][1].top!)
    b = advanceTeam(b, 'right', 1, 0, b.right[1][0].top!)
    expect(b.finals.bottom).not.toBeNull()
  })

  it('picking finals sets champion', () => {
    let b = createBracket('Test', 'Other', 8, items(8))
    // Fill left side
    b = advanceTeam(b, 'left', 0, 0, b.left[0][0].top!)
    b = advanceTeam(b, 'left', 0, 1, b.left[0][1].top!)
    b = advanceTeam(b, 'left', 1, 0, b.left[1][0].top!)
    // Fill right side
    b = advanceTeam(b, 'right', 0, 0, b.right[0][0].top!)
    b = advanceTeam(b, 'right', 0, 1, b.right[0][1].top!)
    b = advanceTeam(b, 'right', 1, 0, b.right[1][0].top!)
    // Pick finals
    const finalsWinner = b.finals.top!
    b = advanceTeam(b, 'finals', 0, 0, finalsWinner)
    expect(b.champion).toEqual(finalsWinner)
    expect(b.finals.winner).toEqual(finalsWinner)
  })

  it('out-of-range round returns original bracket unchanged', () => {
    const b = createBracket('Test', 'Other', 8, items(8))
    const b2 = advanceTeam(b, 'left', 99, 0, { id: 'x', name: 'x', seed: 1 })
    expect(b2).toBe(b) // same reference — no mutation
  })

  it('out-of-range matchIdx returns original bracket unchanged', () => {
    const b = createBracket('Test', 'Other', 8, items(8))
    const b2 = advanceTeam(b, 'left', 0, 99, { id: 'x', name: 'x', seed: 1 })
    expect(b2).toBe(b)
  })

  it('does not mutate the original bracket', () => {
    const b = createBracket('Test', 'Other', 8, items(8))
    const original = JSON.stringify(b)
    advanceTeam(b, 'left', 0, 0, b.left[0][0].top!)
    expect(JSON.stringify(b)).toBe(original)
  })
})

describe('bracketProgress', () => {
  it('0% on fresh bracket', () => {
    const b = createBracket('Test', 'Other', 8, items(8))
    const { pct, done, total } = bracketProgress(b)
    expect(done).toBe(0)
    expect(pct).toBe(0)
    // 8-team: 2 left rounds (2 + 1 = 3 matches), 2 right rounds (3), + 1 finals = 7
    expect(total).toBe(7)
  })

  it('100% after all picks', () => {
    let b = createBracket('Test', 'Other', 8, items(8))
    b = advanceTeam(b, 'left', 0, 0, b.left[0][0].top!)
    b = advanceTeam(b, 'left', 0, 1, b.left[0][1].top!)
    b = advanceTeam(b, 'left', 1, 0, b.left[1][0].top!)
    b = advanceTeam(b, 'right', 0, 0, b.right[0][0].top!)
    b = advanceTeam(b, 'right', 0, 1, b.right[0][1].top!)
    b = advanceTeam(b, 'right', 1, 0, b.right[1][0].top!)
    b = advanceTeam(b, 'finals', 0, 0, b.finals.top!)
    expect(bracketProgress(b).pct).toBe(100)
  })
})

describe('advanceTeam pick validation', () => {
  const make = () => createBracket('t', 'Other', 8, Array.from({ length: 8 }, (_, i) => `T${i}`))

  it('rejects a winner that is not in the match', () => {
    const b = make()
    expect(advanceTeam(b, 'left', 0, 0, { id: 'evil', name: 'evil', seed: 1 })).toBe(b)
  })

  it('stores the server-side team, not the caller-supplied name', () => {
    const b = make()
    const top = b.left[0][0].top!
    const next = advanceTeam(b, 'left', 0, 0, { ...top, name: 'injected' })
    expect(next.left[0][0].winner).toEqual(top)
  })

  it('rejects a finals pick before both finalists exist', () => {
    let b = make()
    b = advanceTeam(b, 'left', 0, 0, b.left[0][0].top!)
    b = advanceTeam(b, 'left', 0, 1, b.left[0][1].top!)
    b = advanceTeam(b, 'left', 1, 0, b.left[1][0].top!)
    expect(advanceTeam(b, 'finals', 0, 0, b.finals.top!)).toBe(b)
  })
})

import { replayPicks } from '../lib/bracket'

describe('replayPicks (per-visitor featured picks)', () => {
  it('applies one visitor picks without touching the base bracket', () => {
    const base = createBracket('T', 'Other', 8, items(8))
    const snapshot = JSON.stringify(base)
    const a = replayPicks(base, [
      { side: 'left', round: 0, match_idx: 0, winner_id: base.left[0][0].top!.id },
      { side: 'left', round: 0, match_idx: 1, winner_id: base.left[0][1].top!.id },
      { side: 'left', round: 1, match_idx: 0, winner_id: base.left[0][0].top!.id },
    ])
    expect(a.left[0][0].winner?.id).toBe(base.left[0][0].top!.id)
    expect(a.finals.top?.id).toBe(base.left[0][0].top!.id)
    expect(JSON.stringify(base)).toBe(snapshot)
    // another visitor with no picks sees an empty bracket
    expect(replayPicks(base, []).left[0][0].winner).toBeNull()
  })
  it('skips picks that no longer fit and out-of-order input', () => {
    const base = createBracket('T', 'Other', 8, items(8))
    const out = replayPicks(base, [
      { side: 'left', round: 1, match_idx: 0, winner_id: 'L-t0' },
      { side: 'bogus', round: 0, match_idx: 0, winner_id: 'x' },
    ])
    expect(out.left[1][0].winner).toBeNull()
  })
})
