import { describe, it, expect } from 'vitest'
import { nextFocusIndex } from '../lib/focus'

describe('nextFocusIndex', () => {
  it('keeps the same position when slots remain after it', () => {
    expect(nextFocusIndex(2, 6)).toBe(2)
  })
  it('falls back to the last slot when the picked one was last', () => {
    expect(nextFocusIndex(5, 4)).toBe(3)
  })
  it('returns -1 when nothing is pickable', () => {
    expect(nextFocusIndex(0, 0)).toBe(-1)
    expect(nextFocusIndex(-1, 3)).toBe(-1)
  })
})
