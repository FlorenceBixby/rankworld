import type { Team, Match, BracketData, BracketSize } from './types'

export const UNIT = 52 // px height per team slot
export const BRACKET_HEIGHT = 2048

export function teamTopY(round: number, matchIdx: number, slot: 'top' | 'bottom'): number {
  const spacing = UNIT * Math.pow(2, round + 1)
  const baseY = spacing / 2 - UNIT
  const matchY = matchIdx * spacing * 2
  return matchY + baseY + (slot === 'bottom' ? UNIT : 0)
}

export function matchupCenterY(round: number, matchIdx: number): number {
  return teamTopY(round, matchIdx, 'top') + UNIT
}

// ─── Bracket factory ─────────────────────────────────────────────────────────

export function createBracket(title: string, category: string, size: BracketSize, items: string[]): BracketData {
  const id = nanoid()
  const half = size / 2
  const leftItems = items.slice(0, half)
  const rightItems = items.slice(half, size)

  function makeRound0(teams: string[], side: string): Match[] {
    const count = teams.length / 2
    return Array.from({ length: count }, (_, i) => ({
      id: `${side}-0-${i}`,
      top: { id: `${side}-t${i * 2}`, name: teams[i * 2] ?? '', seed: i * 2 + 1 },
      bottom: { id: `${side}-t${i * 2 + 1}`, name: teams[i * 2 + 1] ?? '', seed: i * 2 + 2 },
      winner: null,
    }))
  }

  function makeEmptyRounds(side: string, count: number): Match[][] {
    return Array.from({ length: count }, (_, r) =>
      Array.from({ length: half / 4 >> r }, (_, j) => ({
        id: `${side}-${r + 1}-${j}`,
        top: null, bottom: null, winner: null,
      }))
    )
  }

  const rounds = Math.log2(size) - 1 // rounds per side
  const extraRounds = rounds - 1

  return {
    id,
    title,
    category,
    size,
    createdAt: new Date().toISOString(),
    left: [makeRound0(leftItems, 'L'), ...makeEmptyRounds('L', extraRounds)],
    right: [makeRound0(rightItems, 'R'), ...makeEmptyRounds('R', extraRounds)],
    finals: { id: 'finals', top: null, bottom: null, winner: null },
    champion: null,
  }
}

// ─── Demo bracket (Sports Movies 32-team) ────────────────────────────────────

const LEFT_16 = [
  'Hoosiers', 'Miracle', 'Rocky', 'The Karate Kid',
  'Major League', 'Field Of Dreams', 'A League Of Their Own', 'Rudy',
  'Million Dollar Baby', 'Seabiscuit', 'Happy Gilmore', 'Tin Cup',
  'Coach Carter', 'Ali', 'Bull Durham', 'The Sandlot',
]
const RIGHT_16 = [
  'Raging Bull', 'Remember The Titans', 'Caddyshack', 'Secretariat',
  'Moneyball', 'Jerry Maguire', 'The Mighty Ducks', 'Ford Vs Ferrari',
  'Any Given Sunday', 'Vision Quest', 'He Got Game', 'Cool Runnings',
  "White Men Can't Jump", 'The Blind Side', 'Creed', 'The Natural',
]

export function createSportsMoviesBracket(): BracketData {
  return createBracket('Best Sports Movie Ever', 'Movies', 16,
    [...LEFT_16.slice(0, 8), ...RIGHT_16.slice(0, 8)])
}

// One finalist as the single-slot match the finals column draws. The winner is
// the real finals winner, so the loser reads as eliminated and only one slot
// reads as the winner.
export function finalistMatch(finals: Match, which: 'top' | 'bottom'): Match {
  return { id: which === 'top' ? 'finals-top' : 'finals-bot', top: finals[which], bottom: null, winner: finals.winner }
}

// ─── Advancement logic ────────────────────────────────────────────────────────

export function advanceTeam(
  bracket: BracketData,
  side: 'left' | 'right' | 'finals',
  round: number,
  matchIdx: number,
  winner: Team,
): BracketData {
  // The pick must be one of the two teams in a fully seeded match. Use the stored
  // team, never the caller's object, so clients can't write their own names in.
  // The final is a single match, at round 0, match 0.
  const match = side === 'finals'
    ? (round === 0 && matchIdx === 0 ? bracket.finals : undefined)
    : bracket[side][round]?.[matchIdx]
  if (!match?.top || !match.bottom) return bracket
  const stored = [match.top, match.bottom].find(t => t.id === winner.id)
  if (!stored) return bracket
  winner = stored

  const next = structuredClone(bracket)

  if (side === 'finals') {
    // Both finalists must have won their side.
    const won = (rounds: Match[][], finalist: Team | null) => rounds[rounds.length - 1][0].winner?.id === finalist?.id
    if (!won(bracket.left, match.top) || !won(bracket.right, match.bottom)) return bracket
    next.finals.winner = winner
    next.champion = winner
    return next
  }

  // Already picked: later picks stand, so two people making the same pick don't undo each other.
  if (match.winner?.id === winner.id) return next

  const rounds = side === 'left' ? next.left : next.right
  if (!rounds[round]?.[matchIdx]) return bracket
  rounds[round][matchIdx].winner = winner

  const nextRound = round + 1
  const nextMatchIdx = Math.floor(matchIdx / 2)
  const slot: 'top' | 'bottom' = matchIdx % 2 === 0 ? 'top' : 'bottom'

  // Advancing into finals
  const isLastRound = nextRound >= rounds.length
  if (isLastRound) {
    if (side === 'left') {
      next.finals.top = winner
    } else {
      next.finals.bottom = winner
    }
    // Clear old winner if advancing changed it
    next.finals.winner = null
    next.champion = null
    return next
  }

  rounds[nextRound][nextMatchIdx][slot] = winner
  // Clear downstream picks when re-picking
  clearDownstream(rounds, nextRound, nextMatchIdx)
  // This side's last round is open again, so its place in the final is too.
  next.finals[side === 'left' ? 'top' : 'bottom'] = null
  next.finals.winner = null
  next.champion = null
  return next
}

function clearDownstream(rounds: Match[][], round: number, matchIdx: number) {
  if (round >= rounds.length) return
  rounds[round][matchIdx].winner = null
  const nextRound = round + 1
  const nextMatchIdx = Math.floor(matchIdx / 2)
  const slot: 'top' | 'bottom' = matchIdx % 2 === 0 ? 'top' : 'bottom'
  if (nextRound < rounds.length) {
    rounds[nextRound][nextMatchIdx][slot] = rounds[round][matchIdx].winner
    clearDownstream(rounds, nextRound, nextMatchIdx)
  }
}

export function bracketProgress(bracket: BracketData): { done: number; total: number; pct: number } {
  let total = 0, done = 0
  ;[...bracket.left, ...bracket.right].forEach(round =>
    round.forEach(m => { total++; if (m.winner) done++ })
  )
  total++
  if (bracket.finals.winner) done++
  return { done, total, pct: total > 0 ? Math.round(done / total * 100) : 0 }
}

// ─── Tiny nanoid (edge-safe) ──────────────────────────────────────────────────

const ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'
export function nanoid(len = 12): string {
  const bytes = crypto.getRandomValues(new Uint8Array(len))
  return Array.from(bytes, b => ALPHABET[b % ALPHABET.length]).join('')
}

// ─── Per-visitor picks (featured brackets) ───────────────────────────────────

export interface StoredPick {
  side: string
  round: number
  match_idx: number
  winner_id: string
}

// Rebuild one visitor's bracket from the untouched base bracket plus their own
// votes. Earlier rounds replay first so later matchups are seeded before use;
// picks that no longer fit (e.g. an earlier pick was changed) are skipped.
export function replayPicks(base: BracketData, picks: StoredPick[]): BracketData {
  const sideOrder = (s: string) => (s === 'finals' ? 1 : 0)
  const sorted = [...picks].sort((a, b) =>
    sideOrder(a.side) - sideOrder(b.side) || a.round - b.round || a.match_idx - b.match_idx)
  let out = base
  for (const p of sorted) {
    if (p.side !== 'left' && p.side !== 'right' && p.side !== 'finals') continue
    out = advanceTeam(out, p.side, p.round, p.match_idx, { id: p.winner_id, name: '', seed: 0 })
  }
  return out
}

/** Column label for a round on either side of the bracket, derived from the bracket size. */
export function roundLabel(size: number, round: number): string {
  const remaining = size / Math.pow(2, round)
  if (remaining === 2) return 'Final'
  if (remaining === 4) return 'Semifinals'
  if (remaining === 8) return 'Quarterfinals'
  return `Round of ${remaining}`
}

/** A matchup in words: "A vs B" while it is open, "A over B" once it is decided. */
export function matchupLabel({ top, bottom, winner }: Match): string | undefined {
  if (!top || !bottom) return undefined
  if (!winner) return `${top.name} vs ${bottom.name}`
  return winner.id === top.id ? `${top.name} over ${bottom.name}` : `${bottom.name} over ${top.name}`
}

/** Matchups that can be picked now, in the order they are on the page. */
function openMatchups(b: BracketData): { id: string; text: string }[] {
  const rounds = (side: Match[][]) => side.map((matches, r) => ({ label: roundLabel(b.size, r), matches }))
  return [...rounds(b.left), { label: 'Championship', matches: [b.finals] }, ...rounds(b.right).reverse()]
    .flatMap(({ label, matches }) => matches
      .filter(m => m.top && m.bottom && !m.winner)
      .map(m => ({ id: m.id, text: `${label}: ${matchupLabel(m)}` })))
}

/**
 * The matchup to name after a pick: the one it opened, otherwise the next one still open.
 * The same order as the keyboard focus follows (see focus.ts). Empty when none is left.
 */
export function nextMatchup(before: BracketData, after: BracketData): string {
  const was = openMatchups(before), now = openMatchups(after)
  const open = new Set(now.map(m => m.id)), known = new Set(was.map(m => m.id))
  const picked = was.findIndex(m => !open.has(m.id))
  const next = now.find(m => !known.has(m.id)) ?? was.slice(picked + 1).find(m => open.has(m.id)) ?? now[0]
  return next?.text ?? ''
}
