import { describe, it, expect } from 'vitest'
import { nextFocusTarget } from '@/lib/focus'

describe('nextFocusTarget', () => {
  it('skips slots that were removed by the pick and lands on the next one', () => {
    const live = new Set(['c', 'd'])
    expect(nextFocusTarget(['b', 'c', 'd'], ['c', 'd'], (s) => live.has(s))).toBe('c')
  })
  it('falls back to the first pickable slot when nothing after is left', () => {
    expect(nextFocusTarget(['x'], ['a', 'b'], () => false)).toBe('a')
  })
  it('returns undefined when nothing is pickable', () => {
    expect(nextFocusTarget([], [], () => true)).toBeUndefined()
  })
})
