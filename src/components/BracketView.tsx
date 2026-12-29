'use client'
import { useEffect, useRef, useState } from 'react'
import { nextFocusTarget } from '@/lib/focus'
import { announce } from '@/lib/pickui'
import type { PickInput } from '@/lib/pickflow'
import { finalistMatch, matchupLabel, nextMatchup, roundLabel } from '@/lib/bracket'
import type { BracketData, Match, Team } from '@/lib/types'

const COL_WIDTH = 192
const SLOT_H = 44
const SLOT_GAP = 4
const MATCH_H = SLOT_H * 2 + SLOT_GAP
const CHAMP_COL_W = 160
const COL_GAP = 24

type PickFn = (side: 'left' | 'right' | 'finals', round: number, matchIdx: number, winner: Team) => void

export default function BracketView({ bracket, onPick, saving }: { bracket: BracketData; onPick: PickFn; saving?: PickInput | null }) {
  // The team being saved in one match, if that is where the pick on its way was made.
  const savingIn = (side: PickInput['side'], round: number, matchIdx: number) =>
    saving?.side === side && saving.round === round && saving.matchIdx === matchIdx ? saving.winner.id : undefined
  const leftRounds = bracket.left
  const rightRounds = [...bracket.right].reverse()
  const rootRef = useRef<HTMLDivElement>(null)
  // Set on a keyboard pick: the slot pressed, the slots after its match, and
  // all slots before the pick (to spot ones the pick unlocked).
  const pendingFocus = useRef<{ el: HTMLElement; following: HTMLElement[]; before: HTMLElement[]; at: number } | null>(null)

  // A keyboard pick moves focus to the next matchup, which reads it out. Any other pick leaves
  // focus alone, so the next matchup is said here instead.
  const [next, setNext] = useState('')
  const shown = useRef(bracket)
  useEffect(() => {
    if (shown.current === bracket) return
    const text = pendingFocus.current ? '' : nextMatchup(shown.current, bracket)
    shown.current = bracket
    return announce(setNext, text)
  }, [bracket])

  // Picking removes the match's slots from the tab order, which would drop
  // focus to the page. Once the new bracket renders, move it to the next slot.
  useEffect(() => {
    const pending = pendingFocus.current
    const root = rootRef.current
    if (!pending || !root) return
    const slotsNow = () => Array.from(root.querySelectorAll<HTMLElement>('[data-testid="vote-slot"]'))
    const all = slotsNow()
    // Stale (failed pick), or the pressed slot is still pickable: nothing happened.
    if (Date.now() - pending.at > 30000 || all.includes(pending.el)) { pendingFocus.current = null; return }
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
    if (!e.repeat && (e.key === 'Enter' || e.key === ' ')) rememberPick(e.target as HTMLElement)
  }

  const rememberPick = (el: HTMLElement) => {
    if (el.getAttribute('data-testid') !== 'vote-slot') return
    // A new press always replaces an older one: if the earlier pick failed, nothing clears it.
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
    <>
    <div role="status" className="sr-only" data-testid="next-matchup">{next}</div>
    {/* A click with no pointer behind it (detail 0) comes from a screen reader, so focus moves on as for a key. */}
    <div ref={rootRef} onKeyDownCapture={rememberKeyboardPick} onPointerDownCapture={() => { pendingFocus.current = null }} onClickCapture={(e) => { if (e.detail === 0) rememberPick((e.target as HTMLElement).closest<HTMLElement>('.match-slot') ?? rootRef.current!) }} role="region" aria-label="Bracket" tabIndex={0} style={{ overflowX: 'auto', padding: '28px 32px 48px' }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: COL_GAP, minWidth: 'max-content' }}>

        {/* LEFT SIDE */}
        {leftRounds.map((matches, r) => (
          <BracketColumn
            key={`left-${r}`}
            round={r}
            matches={matches}
            roundCount={leftRounds.length}
            label={roundLabel(bracket.size, r)}
            onPick={(matchIdx, winner) => onPick('left', r, matchIdx, winner)}
            savingIn={(matchIdx) => savingIn('left', r, matchIdx)}
          />
        ))}

        {/* CHAMPIONSHIP */}
        <ChampCol bracket={bracket} onPick={onPick} totalRounds={leftRounds.length} saving={savingIn('finals', 0, 0)} />

        {/* RIGHT SIDE */}
        {rightRounds.map((matches, reversedIdx) => {
          const r = bracket.right.length - 1 - reversedIdx
          return (
            <BracketColumn
              key={`right-${r}`}
              round={r}
              matches={matches}
              roundCount={bracket.right.length}
              label={roundLabel(bracket.size, r)}
              onPick={(matchIdx, winner) => onPick('right', r, matchIdx, winner)}
              savingIn={(matchIdx) => savingIn('right', r, matchIdx)}
              mirror
            />
          )
        })}
      </div>
    </div>
    </>
  )
}

// ── Bracket column ────────────────────────────────────────────────────────────

function BracketColumn({ round, matches, roundCount, label, onPick, savingIn, mirror = false }: {
  round: number
  matches: Match[]
  roundCount: number
  label: string
  onPick: (matchIdx: number, winner: Team) => void
  savingIn: (matchIdx: number) => string | undefined
  mirror?: boolean
}) {
  // Spacing between matches increases each round
  const matchSpacing = MATCH_H * Math.pow(2, round) + SLOT_GAP * (Math.pow(2, round) - 1)
  const topOffset = (matchSpacing - MATCH_H) / 2

  return (
    <div role="group" aria-label={label} style={{ display: 'flex', flexDirection: 'column', width: COL_WIDTH, flexShrink: 0 }}>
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
              <MatchSlot match={match} onPick={(w) => onPick(i, w)} saving={savingIn(i)} />
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ── Match slot ────────────────────────────────────────────────────────────────

function MatchSlot({ match, onPick, saving, ready = !!(match.top && match.bottom) }: { match: Match; onPick: (w: Team) => void; saving?: string; ready?: boolean }) {
  const { top, bottom, winner } = match
  const label = matchupLabel(match)

  return (
    <div role={label ? 'group' : undefined} aria-label={label} style={{ display: 'flex', flexDirection: 'column', gap: SLOT_GAP }}>
      {[top, bottom].map((team, i) => {
        const isWinner = team && winner?.id === team.id
        const isElim = team && winner && winner.id !== team.id
        const pickable = !!team && !winner && ready
        const busy = pickable && team.id === saving
        return (
          <div
            key={i}
            className="match-slot"
            data-testid={pickable ? 'vote-slot' : undefined}
            onClick={() => team && pickable && onPick(team)}
            role={pickable ? 'button' : undefined}
            tabIndex={pickable ? 0 : undefined}
            aria-label={team && pickable ? `Pick ${team.name}${busy ? ', saving' : ''}` : undefined}
            aria-busy={busy || undefined}
            onKeyDown={(e: React.KeyboardEvent) => {
              if (!team || !pickable || e.repeat || (e.key !== 'Enter' && e.key !== ' ')) return
              e.preventDefault()
              onPick(team)
            }}
            style={{
              height: SLOT_H, width: COL_WIDTH,
              display: 'flex', alignItems: 'center',
              paddingLeft: isWinner ? 12 : 13,
              paddingRight: 12,
              background: isWinner ? 'var(--accent-dim)' : 'var(--surface)',
              border: `1px solid ${isWinner ? 'var(--accent)' : 'var(--border)'}`,
              borderLeft: isWinner ? '2px solid var(--accent)' : '1px solid var(--border)',
              cursor: busy ? 'progress' : pickable ? 'pointer' : 'default',
              transition: 'all 0.1s',
              borderRadius: 2,
            }}
          >
            {team ? (
              <span className="match-name" style={{
                fontSize: 12, fontWeight: isWinner ? 600 : 400,
                color: isWinner ? 'var(--text)' : isElim ? 'var(--text3)' : 'var(--text2)',
                textDecoration: isElim ? 'line-through' : 'none',
              }}>
                {team.name}
              </span>
            ) : (
              <span style={{ fontSize: 11, color: 'var(--text3)' }}>—</span>
            )}
            {busy && <span className="mono" style={{ marginLeft: 'auto', paddingLeft: 6, flexShrink: 0, fontSize: 10, color: 'var(--text2)' }}>{' Saving…'}</span>}
          </div>
        )
      })}
    </div>
  )
}

// ── Championship column ───────────────────────────────────────────────────────

function ChampCol({ bracket, onPick, totalRounds, saving }: {
  bracket: BracketData
  onPick: PickFn
  totalRounds: number
  saving?: string
}) {
  const { finals, champion } = bracket
  const label = matchupLabel(finals)
  const champY = (MATCH_H * Math.pow(2, totalRounds) + SLOT_GAP * (Math.pow(2, totalRounds) - 1)) / 2 - MATCH_H / 2 + 28

  return (
    <div role="group" aria-label="Championship" style={{ display: 'flex', flexDirection: 'column', width: CHAMP_COL_W + COL_WIDTH, flexShrink: 0 }}>
      <div className="mono" style={{
        fontSize: 9, color: 'var(--accent)', letterSpacing: '0.12em', textTransform: 'uppercase',
        textAlign: 'center', marginBottom: 12, height: 16,
      }}>
        Championship
      </div>
      <div role={label ? 'group' : undefined} aria-label={label} style={{ position: 'relative' }}>
        {/* Left finalist */}
        <div style={{ position: 'absolute', top: champY - SLOT_H - SLOT_GAP / 2, left: 0 }}>
          <MatchSlot
            ready={!!(finals.top && finals.bottom)}
            match={finalistMatch(finals, 'top')}
            saving={saving}
            onPick={() => finals.top && onPick('finals', 0, 0, finals.top)}
          />
        </div>

        {/* Champion display */}
        <div style={{
          position: 'absolute', top: champY - 48, left: COL_WIDTH + COL_GAP / 2,
          width: CHAMP_COL_W - COL_GAP,
          display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center',
        }}>
          <div aria-hidden="true" style={{ fontSize: 20, marginBottom: 8 }}>🏆</div>
          <div
            className="champion-in"
            style={{
              padding: '8px 12px', fontSize: 12, fontWeight: 700,
              color: champion ? 'var(--accent)' : 'var(--text3)',
              background: champion ? 'var(--accent-dim)' : 'transparent',
              border: champion ? '1px solid var(--accent)' : '1px solid var(--border)',
              borderRadius: 4, lineHeight: 1.4, maxWidth: '100%', overflowWrap: 'anywhere',
            }}
          >
            {champion ? champion.name : <span className="mono" style={{ fontSize: 10, letterSpacing: '0.08em' }}>CHAMPION</span>}
          </div>
        </div>

        {/* Right finalist */}
        <div style={{ position: 'absolute', top: champY + SLOT_GAP / 2, left: 0 }}>
          <MatchSlot
            ready={!!(finals.top && finals.bottom)}
            match={finalistMatch(finals, 'bottom')}
            saving={saving}
            onPick={() => finals.bottom && onPick('finals', 0, 0, finals.bottom)}
          />
        </div>
      </div>
    </div>
  )
}
