'use client'
import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react'
import { nextFocusTarget, settlePending } from '@/lib/focus'
import { announce, mayTakeAlong } from '@/lib/pickui'
import type { PickInput } from '@/lib/pickflow'
import { MATCH_H, SLOT_GAP, SLOT_H, finalCentre, matchTop } from '@/lib/bracketlayout'
import { finalistMatch, matchupLabel, nextMatchup, roundLabel } from '@/lib/bracket'
import { SPOT_PX, type TapGuard } from '@/lib/tapguard'
import type { BracketData, Match, Team } from '@/lib/types'

const COL_WIDTH = 192
const CHAMP_COL_W = 160
const COL_GAP = 24

/** Whether a visitor can see and press this slot: its middle is on screen and nothing covers it. */
function onScreen(el: HTMLElement): boolean {
  const r = el.getBoundingClientRect()
  return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
}
/** Where a slot is on screen now. */
function placeOf(el: HTMLElement): string {
  const { x, y } = el.getBoundingClientRect()
  return `${Math.round(x)} ${Math.round(y)}`
}
/** Scrolls as little as needed up and down, and the match to the middle across. `.match` keeps clear of the bars. */
function bringOnScreen(el: HTMLElement, guard?: TapGuard, ended?: () => void, atOnce = false): void {
  const calm = atOnce || window.matchMedia('(prefers-reduced-motion: reduce)').matches
  guard?.follow(() => placeOf(el), () => performance.now(), requestAnimationFrame, ended)
  el.closest('.match')?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: calm ? 'instant' : 'smooth' })
}

/** For a pick sent again by Try again: it goes on to the next match as a new pick does. */
export interface Again { sent(teamId: string, byKey: boolean, spot?: { x: number; y: number }): void }

type PickFn = (side: 'left' | 'right' | 'finals', round: number, matchIdx: number, winner: Team) => void

export default function BracketView({ bracket, onPick, saving, guard, again, onUnseen }: { bracket: BracketData; onPick: PickFn; saving?: PickInput[] | null; guard?: TapGuard; again?: Ref<Again>; onUnseen?: () => void }) {
  // The team being saved in one match, if a pick made there is on its way or waiting its turn.
  const savingIn = (side: PickInput['side'], round: number, matchIdx: number) =>
    saving?.find(p => p.side === side && p.round === round && p.matchIdx === matchIdx)?.winner.id
  const leftRounds = bracket.left
  const rightRounds = [...bracket.right].reverse()
  const rootRef = useRef<HTMLDivElement>(null)
  // Set on a pick: the slot pressed, the slots after its match, all slots before the pick (to spot
  // ones the pick unlocked), and whether it moves focus along (a key or a screen reader) or only the view.
  const pending = useRef<{ el: HTMLElement; following: HTMLElement[]; before: HTMLElement[]; at: number; focus: boolean } | null>(null)

  // What the visitor does with the page between a pick and its answer: then the page is not moved.
  const fingers = useRef(0)
  const movedSince = useRef(false)
  // Where each entry was when it was last pressed.
  const pressedAt = useRef(new Map<string, string>())
  // A second tap on the entry just picked is no such thing. If it is down when the answer comes, the page
  // goes on to this entry once the finger is up.
  const pickSpot = useRef<{ x: number; y: number }>(undefined)
  const tappedAgain = useRef(false)
  const goOn = useRef<HTMLElement | null>(null)
  // WebKit sometimes drops one of two smooth scrolls, the page's or the bracket's: then the rest is done at once.
  const goTo = useCallback((target: HTMLElement) => bringOnScreen(target, guard, () => {
    if (pending.current || movedSince.current || !target.isConnected || onScreen(target)) return
    if (fingers.current) goOn.current = target
    else bringOnScreen(target, guard, undefined, true)
  }), [guard])
  useEffect(() => {
    const touch = (e: TouchEvent) => {
      fingers.current = e.touches.length
      const target = goOn.current
      if (fingers.current || !target) return
      goOn.current = null
      if (movedSince.current || !target.isConnected) return
      guard?.moved(performance.now())
      goTo(target)
    }
    const moved = (e: Event) => {
      const spot = pickSpot.current
      if (e.type === 'pointerdown' && spot && Math.hypot((e as PointerEvent).clientX - spot.x, (e as PointerEvent).clientY - spot.y) <= SPOT_PX) tappedAgain.current = true
      else if (!(e instanceof KeyboardEvent) || /^(Arrow|Page|Home|End)/.test(e.key)) movedSince.current = true
    }
    const heard = { passive: true, capture: true }
    const touches = ['touchstart', 'touchend', 'touchcancel'] as const
    const moves = ['pointerdown', 'pointercancel', 'wheel', 'keydown'] as const // a finger that scrolls cancels its pointer
    for (const t of touches) window.addEventListener(t, touch, heard)
    for (const t of moves) window.addEventListener(t, moved, heard)
    return () => {
      for (const t of touches) window.removeEventListener(t, touch, heard)
      for (const t of moves) window.removeEventListener(t, moved, heard)
    }
  }, [guard, goTo])

  // A keyboard pick moves focus to the next matchup, which reads it out. Any other pick leaves
  // focus alone, so the next matchup is said here instead.
  const [next, setNext] = useState('')
  const shown = useRef(bracket)
  useEffect(() => {
    if (shown.current === bracket) return
    const text = pending.current?.focus ? '' : nextMatchup(shown.current, bracket)
    shown.current = bracket
    return announce(setNext, text)
  }, [bracket])

  // Picking takes the match's slots out of the tab order, which would drop focus to the page, and the
  // next match is often off screen. Once the new bracket renders, go to the next slot: with focus after
  // a key, with the view alone after a tap.
  useEffect(() => {
    const pick = pending.current
    const root = rootRef.current
    if (!pick || !root) return
    const all = Array.from(root.querySelectorAll<HTMLElement>('[data-testid="vote-slot"]'))
    const step = settlePending(pick, all, Date.now())
    if (step === 'wait') return
    pending.current = null
    if (step === 'drop') return
    const fresh = all.filter((el) => !pick.before.includes(el))
    const target = nextFocusTarget(pick.following, fresh.length ? fresh : all, (el) => all.includes(el))
    if (pick.focus) {
      // Only rescue focus that was lost; never take it from something else.
      const active = document.activeElement
      if (active && active !== document.body && active !== pick.el) return
      if (!target) return root.focus()
      target.focus({ preventScroll: true })
      guard?.moved(performance.now(), target)
    }
    const openOnScreen = pick.focus ? !!target && onScreen(target) : all.some(onScreen)
    if (target && mayTakeAlong({ openOnScreen, fingers: fingers.current, movedSince: movedSince.current })) {
      if (!pick.focus) guard?.moved(performance.now())
      goTo(target)
    } else if (target && !openOnScreen && tappedAgain.current) goOn.current = target
  }, [bracket, guard, goTo])

  /** A press on the entry itself, not on Try again. */
  const pressed = (el: HTMLElement | null, focus: boolean, spot?: { x: number; y: number }) => {
    if (el?.dataset.team) pressedAt.current.set(el.dataset.team, placeOf(el))
    rememberPick(el, focus, spot)
  }

  // A key or a screen reader can reach an entry the visitor has scrolled away from. That press only brings it on
  // screen, at once, as Tab does; focus stays on it, and the guard holds back a quick second press. A press on an
  // entry still not in view counts only when it was just brought and nothing brings it closer, as on a tiny screen.
  const brought = useRef<HTMLElement>(null)
  const shownFirst = (e: React.SyntheticEvent) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-testid="vote-slot"]')
    if (!el || onScreen(el)) return false
    const before = placeOf(el)
    bringOnScreen(el, guard, undefined, true)
    if (el === brought.current && placeOf(el) === before) return false
    brought.current = el
    guard?.moved(performance.now(), el)
    e.preventDefault()
    e.stopPropagation()
    onUnseen?.()
    return true
  }

  const rememberPick = (el: HTMLElement | null, focus: boolean, spot?: { x: number; y: number }) => {
    if (el?.getAttribute('data-testid') !== 'vote-slot') return
    // A new press always replaces an older one: if the earlier pick failed, nothing clears it.
    const match = el.parentElement
    const all = Array.from(rootRef.current?.querySelectorAll<HTMLElement>('[data-testid="vote-slot"]') ?? [])
    movedSince.current = tappedAgain.current = false
    goOn.current = null
    pickSpot.current = spot
    pending.current = {
      el,
      focus,
      before: all,
      following: all.filter((o) => match && !match.contains(o) && (el.compareDocumentPosition(o) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0),
      at: Date.now(),
    }
  }

  // A tap on it doesn't move the page if the visitor has scrolled away from that match meanwhile. By key,
  // focus goes on to the next match, so the page always follows: also after the scrolling on the way to the button.
  // The message and its button lie over the page, so a match under them is still the one in front.
  useImperativeHandle(again, () => ({
    sent(teamId, byKey, spot) {
      const el = rootRef.current?.querySelector<HTMLElement>(`[data-team="${CSS.escape(teamId)}"]`)
      if (!el) return
      // Still where it was pressed, even half off screen: the visitor hasn't gone anywhere.
      const unmoved = pressedAt.current.get(teamId) === placeOf(el)
      rememberPick(el, byKey, spot)
      const r = el.getBoundingClientRect()
      const front = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
      movedSince.current = !byKey && !unmoved && !(el.contains(front) || front?.closest('.notes'))
    },
  }))

  return (
    <>
    <div role="status" className="sr-only" data-testid="next-matchup">{next}</div>
    <div
      ref={rootRef}
      role="region"
      aria-label="Bracket"
      tabIndex={0}
      onKeyDownCapture={(e) => { if (!e.repeat && (e.key === 'Enter' || e.key === ' ') && !shownFirst(e)) pressed(e.target as HTMLElement, true) }}
      // A click with no pointer behind it (detail 0) comes from a screen reader, so focus moves on as for a key.
      onClickCapture={(e) => { if (e.detail || !shownFirst(e)) pressed((e.target as HTMLElement).closest<HTMLElement>('.match-slot'), e.detail === 0, e.detail ? { x: e.clientX, y: e.clientY } : undefined) }}
      // The room below is for the messages, so they never cover the last entries. It is part of the bracket, so it swipes along.
      style={{ overflowX: 'auto', padding: '28px 32px 144px' }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: COL_GAP, minWidth: 'max-content' }}>

        {/* LEFT SIDE */}
        {leftRounds.map((matches, r) => (
          <BracketColumn
            key={`left-${r}`}
            round={r}
            matches={matches}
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
              label={roundLabel(bracket.size, r)}
              onPick={(matchIdx, winner) => onPick('right', r, matchIdx, winner)}
              savingIn={(matchIdx) => savingIn('right', r, matchIdx)}
            />
          )
        })}
      </div>
    </div>
    </>
  )
}

// ── Bracket column ────────────────────────────────────────────────────────────

function BracketColumn({ round, matches, label, onPick, savingIn }: {
  round: number
  matches: Match[]
  label: string
  onPick: (matchIdx: number, winner: Team) => void
  savingIn: (matchIdx: number) => string | undefined
}) {
  return (
    <div role="group" aria-label={label} style={{ display: 'flex', flexDirection: 'column', width: COL_WIDTH, flexShrink: 0 }}>
      <div className="mono" style={{
        fontSize: 9, color: 'var(--text3)', letterSpacing: '0.12em', textTransform: 'uppercase',
        textAlign: 'center', marginBottom: 12, height: 16,
      }}>
        {label}
      </div>
      <div style={{ position: 'relative', height: matchTop(round, matches.length - 1) + MATCH_H }}>
        {matches.map((match, i) => (
          <div key={match.id} style={{ position: 'absolute', top: matchTop(round, i) }}>
            <MatchSlot match={match} onPick={(w) => onPick(i, w)} saving={savingIn(i)} />
          </div>
        ))}
      </div>
    </div>
  )
}

// ── Match slot ────────────────────────────────────────────────────────────────

function MatchSlot({ match, onPick, saving, ready = !!(match.top && match.bottom), entries = [match.top, match.bottom] }: { match: Match; onPick: (w: Team) => void; saving?: string; ready?: boolean; entries?: (Team | null)[] }) {
  const { winner } = match
  const label = matchupLabel(match)

  return (
    <div role={label ? 'group' : undefined} aria-label={label} className="match" style={{ display: 'flex', flexDirection: 'column', gap: SLOT_GAP }}>
      {entries.map((team, i) => {
        const isWinner = team && winner?.id === team.id
        const isElim = team && winner && winner.id !== team.id
        const pickable = !!team && !winner && ready
        const busy = pickable && team.id === saving
        return (
          <div
            key={i}
            className="match-slot"
            data-testid={pickable ? 'vote-slot' : undefined}
            data-team={pickable ? team.id : undefined}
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
  const champY = finalCentre(totalRounds)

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
            entries={[finals.top]}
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
            entries={[finals.bottom]}
            saving={saving}
            onPick={() => finals.bottom && onPick('finals', 0, 0, finals.bottom)}
          />
        </div>
      </div>
    </div>
  )
}
