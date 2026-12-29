import type { BracketData, Env, Match } from './types'
import type { StoredPick } from './bracket'

/** People needed before a percentage is shown; below this it says more about chance than the crowd. */
export const MIN_SAMPLE = 10
/** Most vote rows read for one bracket, to keep the query cheap. */
export const MAX_VOTES = 5000
const CACHE_MS = 60_000

export interface CrowdVote extends StoredPick { session: string }

export interface CrowdStats {
  /** Visitors who picked every matchup through to a champion. */
  finished: number
  /** True when there were more votes than MAX_VOTES, so this covers only some visitors. */
  sampled: boolean
  /** Most picked first; null until MIN_SAMPLE visitors have finished. */
  champions: { id: string; count: number }[] | null
  /** Matchups at least MIN_SAMPLE visitors have decided. `wins` counts for `a`. */
  pairs: { a: string; b: string; wins: number; total: number }[]
}

/**
 * Totals across visitors. `votes` must be grouped by session. Each visitor's matchups are rebuilt
 * from their own earlier picks, so a pick that no longer fits is skipped, as in replayPicks
 * (which copies the whole bracket for every pick, too slow for thousands of rows).
 */
export function summarizeVotes(base: BracketData, votes: CrowdVote[]): CrowdStats {
  const sampled = votes.length > MAX_VOTES
  // The row limit can cut the last visitor's picks short, so leave that visitor out.
  const cutOff = sampled ? votes[votes.length - 1].session : null

  const champions = new Map<string, number>()
  const pairs = new Map<string, CrowdStats['pairs'][number]>()
  let finished = 0

  const decide = (top: string | undefined, bottom: string | undefined, winner: string | undefined) => {
    if (!top || !bottom || (winner !== top && winner !== bottom)) return undefined
    const [a, b] = top < bottom ? [top, bottom] : [bottom, top]
    const key = `${a}|${b}`
    const pair = pairs.get(key) ?? { a, b, wins: 0, total: 0 }
    pair.total++
    if (winner === a) pair.wins++
    pairs.set(key, pair)
    return winner
  }

  const addVisitor = (picks: Map<string, string>) => {
    const sideWinner = (side: 'left' | 'right') => {
      let teams = base[side][0].flatMap((m: Match) => [m.top?.id, m.bottom?.id])
      for (let round = 0; teams.length > 1; round++) {
        teams = Array.from({ length: teams.length / 2 }, (_, i) =>
          decide(teams[i * 2], teams[i * 2 + 1], picks.get(`${side}|${round}|${i}`)))
      }
      return teams[0]
    }
    const champion = decide(sideWinner('left'), sideWinner('right'), picks.get('finals|0|0'))
    if (!champion) return
    finished++
    champions.set(champion, (champions.get(champion) ?? 0) + 1)
  }

  let session: string | null = null
  let picks = new Map<string, string>()
  for (const v of votes) {
    if (v.session === cutOff) break
    if (v.session !== session) {
      if (session !== null) addVisitor(picks)
      session = v.session
      picks = new Map()
    }
    // Finals are a single match, whatever round and index were stored.
    picks.set(v.side === 'finals' ? 'finals|0|0' : `${v.side}|${v.round}|${v.match_idx}`, v.winner_id)
  }
  if (session !== null) addVisitor(picks)

  return {
    finished,
    sampled,
    champions: finished < MIN_SAMPLE ? null
      : [...champions].map(([id, count]) => ({ id, count })).sort((x, y) => y.count - x.count || (x.id < y.id ? -1 : 1)),
    pairs: [...pairs.values()].filter(p => p.total >= MIN_SAMPLE),
  }
}

export function headToHead(stats: CrowdStats, winner: string, loser: string): { wins: number; total: number } | null {
  const p = stats.pairs.find(p => (p.a === winner && p.b === loser) || (p.a === loser && p.b === winner))
  if (!p) return null
  return { wins: p.a === winner ? p.wins : p.total - p.wins, total: p.total }
}

/** Whole percent, keeping 0% and 100% for results that really are nobody or everybody. */
export function percent(count: number, total: number): number {
  if (count <= 0 || total <= 0) return 0
  if (count >= total) return 100
  return Math.min(99, Math.max(1, Math.round((count / total) * 100)))
}

// Held for a minute per Worker instance, so a busy bracket costs about one read a minute.
const cache = new Map<string, { until: number; stats: Promise<CrowdStats> }>()

/** Only for featured brackets: there each visitor fills in their own copy. */
export function getCrowdStats(db: Env['DB'], bracketId: string, base: BracketData): Promise<CrowdStats> {
  const now = Date.now()
  const hit = cache.get(bracketId)
  if (hit && hit.until > now) return hit.stats
  const stats = (async () => {
    // The primary key starts with (bracket_id, session), so this order needs no sort.
    const { results } = await db.prepare(
      'SELECT session, side, round, match_idx, winner_id FROM votes WHERE bracket_id = ? ORDER BY session LIMIT ?'
    ).bind(bracketId, MAX_VOTES + 1).all()
    return summarizeVotes(base, results ?? [])
  })()
  cache.set(bracketId, { until: now + CACHE_MS, stats })
  stats.catch(() => cache.delete(bracketId))
  return stats
}
