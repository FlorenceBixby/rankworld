// How everyone else decided this bracket. Shown only once it has a champion, so it can't sway picks.
import type { BracketData } from '@/lib/types'
import { MIN_SAMPLE, headToHead, percent, type CrowdStats } from '@/lib/crowd'
import { roundLabel } from '@/lib/bracket'

const TOP = 5
const note = { fontSize: 13, color: 'var(--text2)', margin: 0 } as const
const heading = { fontSize: 13, fontWeight: 700, color: 'var(--text)', margin: '0 0 8px' } as const
const list = { listStyle: 'none', margin: 0, padding: 0 } as const
const rowStyle = { display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 13, color: 'var(--text)' } as const
const figure = { flexShrink: 0, color: 'var(--text2)' } as const

export default function CrowdPanel({ bracket, stats }: { bracket: BracketData; stats: CrowdStats }) {
  const names = new Map([...bracket.left[0], ...bracket.right[0]]
    .flatMap(m => [m.top, m.bottom]).flatMap(t => t ? [[t.id, t.name] as const] : []))

  const champions = stats.champions?.slice(0, TOP) ?? []
  const mine = bracket.champion
  if (stats.champions && mine && !champions.some(c => c.id === mine.id)) {
    champions.push(stats.champions.find(c => c.id === mine.id) ?? { id: mine.id, count: 0 })
  }

  // This bracket's matchups, final first, that enough people have also decided.
  const lastRound = bracket.left.length - 1
  const matchups = [
    { label: 'Final', match: bracket.finals },
    ...bracket.left.flatMap((_, i) => {
      const r = lastRound - i
      return [...bracket.left[r], ...bracket.right[r]].map(match => ({ label: roundLabel(bracket.size, r), match }))
    }),
  ].flatMap(({ label, match: { top, bottom, winner } }) => {
    if (!top || !bottom || !winner) return []
    const loser = winner.id === top.id ? bottom : top
    const result = headToHead(stats, winner.id, loser.id)
    return result ? [{ key: `${winner.id}|${loser.id}`, label, text: `${winner.name} over ${loser.name}`, ...result }] : []
  })

  return (
    <section
      data-testid="crowd-panel"
      aria-label="Crowd stats"
      style={{ marginTop: 12, padding: 16, maxWidth: 560, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 4, overflowWrap: 'anywhere' }}
    >
      {stats.champions ? (
        <>
          <h2 style={heading}>Crowd’s champion</h2>
          <ul style={list}>
            {champions.map(c => (
              <li key={c.id} data-champion={c.id} style={{ marginBottom: 8 }}>
                <div style={{ ...rowStyle, fontWeight: c.id === mine?.id ? 700 : 400 }}>
                  <span style={{ minWidth: 0 }}>{names.get(c.id)}</span>
                  <span style={figure}>{`${percent(c.count, stats.finished)}%`}</span>
                </div>
                <div aria-hidden="true" style={{ height: 3, marginTop: 3, background: 'var(--border)', borderRadius: 2 }}>
                  <div style={{ width: `${percent(c.count, stats.finished)}%`, height: '100%', background: 'var(--accent)', borderRadius: 2 }} />
                </div>
              </li>
            ))}
          </ul>
          <p style={{ ...note, fontSize: 12 }}>
            {`Based on ${stats.sampled ? 'a sample of ' : ''}${stats.finished} finished brackets. Updates every minute.`}
          </p>
        </>
      ) : (
        <p style={note}>{`Crowd stats appear once ${MIN_SAMPLE} people finish this bracket (${stats.finished} so far).`}</p>
      )}
      {matchups.length > 0 && (
        <details style={{ marginTop: 12 }}>
          <summary className="tap" style={{ ...heading, margin: 0, padding: '6px 0', cursor: 'pointer' }}>{`Head-to-head win rates (${matchups.length})`}</summary>
          <ul style={list}>
            {matchups.map(m => (
              <li key={m.key} style={{ ...rowStyle, padding: '6px 0', borderTop: '1px solid var(--border)' }}>
                <span style={{ minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 11, color: 'var(--text2)' }}>{m.label}</span>
                  {m.text}
                </span>
                <span style={figure}>{`${percent(m.wins, m.total)}% (${m.wins} of ${m.total})`}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}
