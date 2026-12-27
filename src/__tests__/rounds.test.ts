import { describe, it, expect } from 'vitest'
import { roundLabel } from '@/lib/bracket'

describe('roundLabel (derived from bracket size)', () => {
  it('8 teams', () => {
    expect([0, 1].map(r => roundLabel(8, r))).toEqual(['Quarterfinals', 'Semifinals'])
  })
  it('16 teams never says Round of 64', () => {
    const labels = [0, 1, 2].map(r => roundLabel(16, r))
    expect(labels).toEqual(['Round of 16', 'Quarterfinals', 'Semifinals'])
    expect(labels.join(' ')).not.toMatch(/64|32/)
  })
  it('32 teams', () => {
    expect([0, 1, 2, 3].map(r => roundLabel(32, r))).toEqual(['Round of 32', 'Round of 16', 'Quarterfinals', 'Semifinals'])
  })
  it('64 teams', () => {
    expect([0, 1, 2, 3, 4].map(r => roundLabel(64, r))).toEqual(['Round of 64', 'Round of 32', 'Round of 16', 'Quarterfinals', 'Semifinals'])
  })
})
