'use client'
import { useEffect, useRef } from 'react'
import { motion } from 'framer-motion'
import { nextFocusTarget } from '@/lib/focus'
import type { BracketData, Match, Team } from '@/lib/types'

const COL_WIDTH = 192
const SLOT_H = 44
const SLOT_GAP = 4
const MATCH_H = SLOT_H * 2 + SLOT_GAP
const CHAMP_COL_W = 160
const COL_GAP = 24

type PickFn = (side: 'left' | 'right' | 'finals', round: number, matchIdx: number, winner: Team) => void

export default function BracketView({ bracket, onPick }: { bracket: BracketData; onPick: PickFn }) {
  const leftRounds = bracket.left
  const rightRounds = [...bracket.right].reverse()
  const rootRef = useRef<HTMLDivElement>(null)
  // Set on a keyboard pick: the slot pressed, the slots after its match, and
  // all slots before the pick (to spot ones the pick unlocked).
  const pendingFocus = useRef<{ el: HTMLElement; following: HTMLElement[]; before: HTMLElement[]; at: number } | null>(null)

  // Picking removes the match's slots from the tab order, which would drop
  // focus to the page. Once the new bracket renders, move it to the next slot.
  useEffect(() => {
    const pending = pendingFocus.current
    const root = rootRef.current
    if (!pending || !root) return
    const slotsNow = () => Array.from(root.querySelectorAll<HTMLElement>('[data-testid="vote-slot"]'))
    const all = slotsNow()
    // Stale (failed pick), or the pressed slot is still pickable: nothing happened.
    if (Date.now() - pending.at > 15000 || all.includes(pending.el)) { pendingFocus.current = null; return }
    pendingFocus.current = null
    // Only rescue focus that was lost; never take it from something else.
    const active = document.activeElement
    if (active && active !== document.body && active !== pending.el) return
    const fresh = all.filter((el) => !pending.before.includes(el))
    const target = nextFocusTarget(pending.following, fresh.length ? fresh : all, (el) => all.includes(el))
    if (target) target.focus()
    else root.focus()
  }, [bracket])

  const rememberKeyboardPick = (e: React.KeyboardEvent) => {
    const el = e.target as HTMLElement
    if (e.repeat || (e.key !== 'Enter' && e.key !== ' ') || el.getAttribute('data-testid') !== 'vote-slot') return
    const prev = pendingFocus.current
    if (prev && Date.now() - prev.at < 15000) return // a pick is already in flight
    const match = el.parentElement
    const all = Array.from(rootRef.current?.querySelectorAll<HTMLElement>('[data-testid="vote-slot"]') ?? [])
    pendingFocus.current = {
      el,
      before: all,
      following: all.filter((o) => match && !match.contains(o) && (el.compareDocumentPosition(o) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0),
      at: Date.now(),
    }
  }

  return (
    <div ref={rootRef} onKeyDownCapture={rememberKeyboardPick} onPointerDownCapture={() => { pendingFocus.current = null }} role="region" aria-label="Bracket" tabIndex={0} style={{ overflowX: 'auto', padding: '28px 32px 48px' }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: COL_GAP, minWidth: 'max-content' }}>

        {/* LEFT SIDE */}
        {leftRounds.map((matches, r) => (
          <BracketColumn
            key={`left-${r}`}
            round={r}
            matches={matches}
            roundCount={leftRounds.length}
            label={roundLabel(r, leftRounds.length)}
            onPick={(matchIdx, winner) => onPick('left', r, matchIdx, winner)}
          />
        ))}

        {/* CHAMPIONSHIP */}
        <ChampCol bracket={bracket} onPick={onPick} totalRounds={leftRounds.length} />

        {/* RIGHT SIDE */}
        {rightRounds.map((matches, reversedIdx) => {
          const r = bracket.right.length - 1 - reversedIdx
          return (
            <BracketColumn
              key={`right-${r}`}
              round={r}
              matches={matches}
              roundCount={bracket.right.length}
              label={roundLabel(r, bracket.right.length)}
              onPick={(matchIdx, winner) => onPick('right', r, matchIdx, winner)}
              mirror
            />
          )
        })}
      </div>
    </div>
  )
}

function roundLabel(round: number, total: number): string {
  const labels = ['Round of 64', 'Round of 32', 'Sweet 16', 'Elite 8', 'Final Four', 'Semifinal']
  if (total <= labels.length) return labels[total - 1 - (total - 1 - round)] ?? `Round ${round + 1}`
  return `Round ${round + 1}`
}

// ── Bracket column ────────────────────────────────────────────────────────────

function BracketColumn({ round, matches, roundCount, label, onPick, mirror = false }: {
  round: number
  matches: Match[]
  roundCount: number
  label: string
  onPick: (matchIdx: number, winner: Team) => void
  mirror?: boolean
}) {
  // Spacing between matches increases each round
  const matchSpacing = MATCH_H * Math.pow(2, round) + SLOT_GAP * (Math.pow(2, round) - 1)
  const topOffset = (matchSpacing - MATCH_H) / 2

  return (
    <div style={{ display: 'flex', flexDirection: 'column', width: COL_WIDTH, flexShrink: 0 }}>
      <div className="mono" style={{
        fontSize: 9, color: 'var(--text3)', letterSpacing: '0.12em', textTransform: 'uppercase',
        textAlign: 'center', marginBottom: 12, height: 16,
      }}>
        {label}
      </div>
      <div style={{ position: 'relative' }}>
        {matches.map((match, i) => {
          const marginTop = i === 0 ? topOffset : matchSpacing - MATCH_H
          return (
            <div key={match.id} style={{ marginTop: i === 0 ? topOffset : matchSpacing - MATCH_H }}>
              <MatchSlot match={match} onPick={(w) => onPick(i, w)} />
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ── Match slot ────────────────────────────────────────────────────────────────

function MatchSlot({ match, onPick, ready = !!(match.top && match.bottom) }: { match: Match; onPick: (w: Team) => void; ready?: boolean }) {
  const { top, bottom, winner } = match

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: SLOT_GAP }}>
      {[top, bottom].map((team, i) => {
        const isWinner = team && winner?.id === team.id
        const isElim = team && winner && winner.id !== team.id
        const pickable = !!team && !winner && ready
        return (
          <motion.div
            key={i}
            data-testid={pickable ? 'vote-slot' : undefined}
            onClick={() => team && pickable && onPick(team)}
            role={pickable ? 'button' : undefined}
            tabIndex={pickable ? 0 : undefined}
            aria-label={team && pickable ? `Pick ${team.name}` : undefined}
            onKeyDown={(e: React.KeyboardEvent) => {
              if (!team || !pickable || e.repeat || (e.key !== 'Enter' && e.key !== ' ')) return
              e.preventDefault()
              onPick(team)
            }}
            whileHover={pickable ? { x: 2 } : {}}
            style={{
              height: SLOT_H, width: COL_WIDTH,
              display: 'flex', alignItems: 'center',
              paddingLeft: isWinner ? 12 : 13,
              paddingRight: 12,
              background: isWinner ? 'var(--accent-dim)' : 'var(--surface)',
              border: `1px solid ${isWinner ? 'var(--accent)' : 'var(--border)'}`,
              borderLeft: isWinner ? '2px solid var(--accent)' : '1px solid var(--border)',
              cursor: pickable ? 'pointer' : 'default',
              transition: 'all 0.1s',
              borderRadius: 2,
            }}
          >
            {team ? (
              <span style={{
                fontSize: 12, fontWeight: isWinner ? 600 : 400,
                color: isWinner ? 'var(--text)' : isElim ? 'var(--text3)' : 'var(--text2)',
                textDecoration: isElim ? 'line-through' : 'none',
                overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
              }}>
                {team.name}
              </span>
            ) : (
              <span style={{ fontSize: 11, color: 'var(--text3)' }}>—</span>
            )}
          </motion.div>
        )
      })}
    </div>
  )
}

// ── Championship column ───────────────────────────────────────────────────────

function ChampCol({ bracket, onPick, totalRounds }: {
  bracket: BracketData
  onPick: PickFn
  totalRounds: number
}) {
  const { finals, champion } = bracket
  const champY = (MATCH_H * Math.pow(2, totalRounds) + SLOT_GAP * (Math.pow(2, totalRounds) - 1)) / 2 - MATCH_H / 2 + 28

  return (
    <div style={{ display: 'flex', flexDirection: 'column', width: CHAMP_COL_W + COL_WIDTH, flexShrink: 0 }}>
      <div className="mono" style={{
        fontSize: 9, color: 'var(--accent)', letterSpacing: '0.12em', textTransform: 'uppercase',
        textAlign: 'center', marginBottom: 12, height: 16,
      }}>
        Championship
      </div>
      <div style={{ position: 'relative' }}>
        {/* Left finalist */}
        <div style={{ position: 'absolute', top: champY - SLOT_H - SLOT_GAP / 2, left: 0 }}>
          <MatchSlot
            ready={!!(finals.top && finals.bottom)}
            match={{ id: 'finals-top', top: finals.top, bottom: null, winner: finals.winner ? finals.top : null }}
            onPick={() => finals.top && onPick('finals', 0, 0, finals.top)}
          />
        </div>

        {/* Champion display */}
        <div style={{
          position: 'absolute', top: champY - 48, left: COL_WIDTH + COL_GAP / 2,
          width: CHAMP_COL_W - COL_GAP,
          display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center',
        }}>
          <div style={{ fontSize: 20, marginBottom: 8 }}>🏆</div>
          <motion.div
            animate={champion ? { opacity: 1, scale: 1 } : { opacity: 1, scale: 1 }}
            initial={{ opacity: 0, scale: 0.9 }}
            style={{
              padding: '8px 12px', fontSize: 12, fontWeight: 700,
              color: champion ? 'var(--accent)' : 'var(--text3)',
              background: champion ? 'var(--accent-dim)' : 'transparent',
              border: champion ? '1px solid var(--accent)' : '1px solid var(--border)',
              borderRadius: 4, lineHeight: 1.4, maxWidth: '100%',
            }}
          >
            {champion ? champion.name : <span className="mono" style={{ fontSize: 10, letterSpacing: '0.08em' }}>CHAMPION</span>}
          </motion.div>
        </div>

        {/* Right finalist */}
        <div style={{ position: 'absolute', top: champY + SLOT_GAP / 2, left: 0 }}>
          <MatchSlot
            ready={!!(finals.top && finals.bottom)}
            match={{ id: 'finals-bot', top: finals.bottom, bottom: null, winner: finals.winner ? finals.bottom : null }}
            onPick={() => finals.bottom && onPick('finals', 0, 0, finals.bottom)}
          />
        </div>
      </div>
    </div>
  )
}
