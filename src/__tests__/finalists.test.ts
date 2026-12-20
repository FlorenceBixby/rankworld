import { describe, it, expect } from 'vitest'
import { finalistMatch } from '@/lib/bracket'
import type { Match, Team } from '@/lib/types'

const a = { id: 'a', name: 'A' } as Team
const b = { id: 'b', name: 'B' } as Team

describe('finalistMatch', () => {
  it('marks only the real winner, not both finalists', () => {
    const finals = { id: 'finals', top: a, bottom: b, winner: b } as Match
    expect(finalistMatch(finals, 'top').winner?.id).toBe('b')
    expect(finalistMatch(finals, 'bottom').winner?.id).toBe('b')
    expect(finalistMatch(finals, 'top').top?.id).toBe('a')
  })
  it('has no winner before the final is decided', () => {
    const finals = { id: 'finals', top: a, bottom: b, winner: null } as Match
    expect(finalistMatch(finals, 'top').winner).toBeNull()
  })
})
