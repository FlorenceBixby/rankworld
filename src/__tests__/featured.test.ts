import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { advanceTeam } from '@/lib/bracket'
import { CATEGORIES } from '@/lib/categories'
import { moderateItems } from '@/lib/moderation'
import { HOME_FEATURED } from '@/lib/featured'
import type { BracketData, Match } from '@/lib/types'

// Reads the seed rows straight from the migration files, so a bad row fails here
// instead of on the live site.
const ROW = /INSERT (?:OR IGNORE )?INTO brackets \([^)]*\) VALUES \('([^']+)', 'featured', '((?:[^']|'')*)', '([^']+)', (\d+), '((?:[^']|'')*)', 1, '([^']+)', \d+, \d+\);/g

const unquote = (s: string) => s.replace(/''/g, "'")

const sql = readdirSync('migrations')
  .filter(f => f.endsWith('.sql'))
  .sort()
  .map(f => readFileSync(`migrations/${f}`, 'utf8'))
  .join('\n')

const rows = [...sql.matchAll(ROW)]
  .map(m => ({
    id: m[1], title: unquote(m[2]), category: m[3], size: Number(m[4]),
    data: JSON.parse(unquote(m[5])) as BracketData, shareToken: m[6],
  }))

const teams = (b: BracketData) =>
  [...b.left[0], ...b.right[0]].flatMap((m: Match) => [m.top!, m.bottom!])

// Play every match by picking the top team, in round order.
function playThrough(base: BracketData): BracketData {
  let b = base
  for (const side of ['left', 'right'] as const) {
    for (let r = 0; r < b[side].length; r++) {
      for (let i = 0; i < b[side][r].length; i++) b = advanceTeam(b, side, r, i, b[side][r][i].top!)
    }
  }
  return advanceTeam(b, 'finals', 0, 0, b.finals.top!)
}

describe('featured brackets', () => {
  it('has at least 10, with unique ids, titles and share tokens', () => {
    expect(rows.length).toBeGreaterThanOrEqual(10)
    // a seed row the pattern above cannot read must not be skipped silently
    expect(rows.length).toBe(sql.match(/INSERT (?:OR IGNORE )?INTO brackets/g)!.length)
    for (const key of ['id', 'title', 'shareToken'] as const) {
      expect(new Set(rows.map(r => r[key])).size).toBe(rows.length)
    }
  })

  it('links the homepage only to seeded brackets', () => {
    const seeded = rows.map(({ title, category, size, shareToken }) => ({ title, category, size, shareToken }))
    for (const bracket of HOME_FEATURED) expect(seeded).toContainEqual(bracket)
  })

  it.each(rows)('$title is a complete, playable bracket', row => {
    expect(CATEGORIES).toContain(row.category)
    expect(row.shareToken).toMatch(/^[0-9a-zA-Z_-]{10}$/)
    expect(row.data).toMatchObject({ id: row.id, title: row.title, category: row.category, size: row.size, champion: null })

    // every round is there, and nothing is picked in advance
    const rounds = Math.log2(row.size) - 1
    const perRound = Array.from({ length: rounds }, (_, r) => row.size / 4 >> r)
    for (const side of [row.data.left, row.data.right]) {
      expect(side.map(r => r.length)).toEqual(perRound)
      expect(side.flat().every(m => m.winner === null)).toBe(true)
      expect(side.slice(1).flat().every(m => m.top === null && m.bottom === null)).toBe(true)
    }
    expect(row.data.finals).toMatchObject({ top: null, bottom: null, winner: null })

    const all = teams(row.data)
    expect(all).toHaveLength(row.size)
    expect(new Set(all.map(t => t.id)).size).toBe(row.size)
    expect(new Set(all.map(t => t.name)).size).toBe(row.size)
    expect(all.map(t => t.seed).sort((a, b) => a - b)).toEqual(Array.from({ length: row.size }, (_, i) => i + 1))
    expect(all.every(t => t.name.length >= 1 && t.name.length <= 80)).toBe(true)
    expect(moderateItems([row.title, ...all.map(t => t.name)]).ok).toBe(true)

    expect(playThrough(row.data).champion).not.toBeNull()
  })
})
