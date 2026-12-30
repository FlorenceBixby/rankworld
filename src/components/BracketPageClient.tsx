'use client'
import { useState, useCallback, useRef, useEffect } from 'react'
import Turnstile from '@/components/Turnstile'
import Link from 'next/link'
import type { BracketData, Team } from '@/lib/types'
import { bracketProgress } from '@/lib/bracket'
import { sendPick, type PickInput } from '@/lib/pickflow'
import { championShareText, shareLink } from '@/lib/share'
import {
  endSave, fetchLatest, focusPanel, focusWasLost, holdWhileSaving, keepRead, keepSaved, latestOf, mayBeStale,
  noAnswer, oneAtATime, readAfterBurst, sendReport, showAfter, startRead, startSave, watchSaved, withTimeLimit,
} from '@/lib/pickui'
import ChampionPanel from '@/components/ChampionPanel'
import BracketView from '@/components/BracketView'
import CrowdPanel from '@/components/CrowdPanel'
import type { CrowdStats } from '@/lib/crowd'

interface Props {
  initialBracket: BracketData
  bracketId: string
  shareToken: string
  /** Whether visitors each fill in their own copy, so there is a crowd to compare with. */
  crowdStats?: boolean
}

export default function BracketPageClient({ initialBracket, bracketId, shareToken, crowdStats = false }: Props) {
  const [bracket, setBracket] = useState<BracketData>(() => latestOf(initialBracket))
  // Which share button last copied, so the confirmation shows on that one.
  const [copied, setCopied] = useState<'link' | 'pick' | null>(null)
  const [reported, setReported] = useState(false)
  const [reportFailed, setReportFailed] = useState(false)
  const reporting = useRef(oneAtATime())
  const { pct } = bracketProgress(bracket)
  // Verification happens once per visitor session: the first pick carries a widget token, then the
  // server remembers this browser (signed cookie) and later picks send none.
  const tsToken = useRef<string | null>(null)
  const [tsKey, setTsKey] = useState(0)
  const [verified, setVerified] = useState(false)
  const verifiedRef = useRef(false)
  const gate = useRef(oneAtATime())
  // The pick on its way to the server, and what to say if another is tapped before it lands.
  const [saving, setSaving] = useState<PickInput | null>(null)
  const [busyMsg, setBusyMsg] = useState('')
  // The sign waits a moment, so a quick save doesn't flicker.
  const [shownSaving, setShownSaving] = useState<PickInput | null>(null)
  useEffect(() => showAfter(setShownSaving, saving), [saving])

  // A page brought back may be behind: a save can land after it was left, or the browser can show
  // the copy it first loaded.
  useEffect(() => {
    setBracket(latestOf(initialBracket))
    return watchSaved(initialBracket, setBracket)
  }, [initialBracket])
  useEffect(() => {
    const arrival = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
    if (!mayBeStale(initialBracket, arrival?.type)) return
    const shownNow = latestOf(initialBracket), number = startRead(initialBracket)
    void fetchLatest(`/api/brackets/${bracketId}`, shownNow, data => keepRead(initialBracket, shownNow, data, number), fetch)
  }, [initialBracket, bracketId])
  const [voteMsg, setVoteMsg] = useState<string | null>(null)
  const [canRetry, setCanRetry] = useState(false)
  const lastPick = useRef<PickInput | null>(null)

  const waitForToken = useCallback(async (): Promise<string | null> => {
    for (let i = 0; !tsToken.current && i < 40; i++) {
      if (i === 2) setVoteMsg('Checking you’re human…')
      await new Promise(r => setTimeout(r, 250))
    }
    const t = tsToken.current
    tsToken.current = null // tokens are single-use
    return t
  }, [])

  // Set when a pick made here decides the bracket, not when a decided one is opened.
  const justDecided = useRef(false)
  // A champion that a read brought, so that it is said too.
  const [newChampion, setNewChampion] = useState<Team | null>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  // The last pick is made far below the panel and leaves no slot to focus. This
  // runs after BracketView's own focus effect, so it has the last word.
  useEffect(() => {
    if (!justDecided.current || !bracket.champion) return
    justDecided.current = false
    focusPanel(panelRef.current)
  }, [bracket])

  // Crowd stats load only once the bracket is decided. An extra: if they don't load, show nothing.
  const [crowd, setCrowd] = useState<CrowdStats | null>(null)
  const decided = !!bracket.champion
  useEffect(() => {
    if (!crowdStats || !decided) return
    let stale = false
    fetch(`/api/brackets/${bracketId}?crowd=1`)
      .then(r => r.ok ? r.json() as Promise<{ crowd: CrowdStats | null }> : null)
      .then(body => { if (!stale && body) setCrowd(body.crowd) })
      .catch(() => {})
    return () => { stale = true }
  }, [crowdStats, decided, bracketId])

  const handlePick = useCallback(async (
    side: 'left' | 'right' | 'finals',
    round: number,
    matchIdx: number,
    winner: Team
  ) => {
    const pick: PickInput = { side, round, matchIdx, winner }
    await holdWhileSaving(gate.current, {
      start: () => setSaving(pick),
      busy: () => setBusyMsg('Still saving your last pick. That tap wasn’t counted.'),
      done: () => { setSaving(null); setBusyMsg('') },
    }, async () => {
      setVoteMsg(null)
      setNewChampion(null)
      setCanRetry(false)
      lastPick.current = pick
      const number = startSave(initialBracket)
      try {
        const out = await sendPick({
          url: `/api/brackets/${bracketId}`,
          pick,
          verified: verifiedRef.current,
          takeToken: waitForToken,
          freshToken: async () => { tsToken.current = null; setVerified(false); setTsKey(k => k + 1); return waitForToken() },
          fetchFn: withTimeLimit(fetch),
        })
        if (out.kind === 'saved') {
          verifiedRef.current = true
          setVerified(true)
          if (out.bracket && keepSaved(initialBracket, out.bracket, number)) {
            justDecided.current = !!out.bracket.champion
            setBracket(out.bracket)
          }
          setVoteMsg(null)
        } else {
          if (out.unanswered) noAnswer(initialBracket)
          // A spent (or never-delivered) widget token cannot be reused: treat the visitor as not yet
          // verified and remount the widget so Try again has a fresh token waiting.
          if (out.widget || out.tokenSpent) { verifiedRef.current = false; setVerified(false); tsToken.current = null; setTsKey(k => k + 1) }
          setVoteMsg(out.message)
          setCanRetry(out.retryable)
        }
      } finally {
        endSave(initialBracket)
      }
    })
  }, [bracketId, waitForToken, initialBracket])

  const retryPick = useCallback(() => {
    const p = lastPick.current
    if (!p) { retriedByKey.current = false; setVoteMsg(null); setCanRetry(false); tsToken.current = null; setTsKey(k => k + 1); return }
    handlePick(p.side, p.round, p.matchIdx, p.winner)
  }, [handlePick])

  // Try again goes away while the pick is sent. Pressed from the keyboard, that would drop focus to
  // the page, so it goes back to the button if the pick fails again, or on to a slot if it is saved.
  // A visitor who has moved on in the meantime stays where they are.
  const retryRef = useRef<HTMLButtonElement>(null)
  const retriedByKey = useRef(false)
  useEffect(() => {
    if (!canRetry || !retriedByKey.current) return
    retriedByKey.current = false
    if (focusWasLost(document.activeElement, document.body)) retryRef.current?.focus()
  }, [canRetry])
  useEffect(() => {
    const movedOn = () => { retriedByKey.current = false }
    document.addEventListener('pointerdown', movedOn, true)
    return () => document.removeEventListener('pointerdown', movedOn, true)
  }, [])
  useEffect(() => {
    if (!retriedByKey.current) return
    retriedByKey.current = false
    if (document.activeElement === document.body) document.querySelector<HTMLElement>('[data-testid="vote-slot"]')?.focus()
  }, [bracket])

  // Picks that were on their way together: once the last has its answer, show what the site has.
  useEffect(() => readAfterBurst(initialBracket, `/api/brackets/${bracketId}`, (was, is) => {
    if (is.champion?.id !== was.champion?.id) setNewChampion(is.champion)
    // Without a champion the panel goes away. Focus that was in it moves on to a slot, as after Try again.
    if (!is.champion && panelRef.current?.contains(document.activeElement)) retriedByKey.current = true
  }, withTimeLimit(fetch)), [initialBracket, bracketId])

  const [shareFailed, setShareFailed] = useState(false)
  const sharing = useRef(false)
  const copiedTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const share = useCallback(async (from: 'link' | 'pick', text?: string) => {
    // A second tap while the share sheet is opening would fail and fall back to copying.
    if (sharing.current) return
    sharing.current = true
    setShareFailed(false)
    // Share sheet on touch devices only; desktop keeps one-click copy.
    const touch = window.matchMedia('(pointer: coarse)').matches
    const result = await shareLink({
      share: touch && navigator.share ? (d) => navigator.share(d) : undefined,
      writeText: navigator.clipboard ? (t) => navigator.clipboard.writeText(t) : undefined,
    }, document.title, window.location.href, text).finally(() => { sharing.current = false })
    if (result === 'copied') {
      setCopied(from)
      clearTimeout(copiedTimer.current)
      copiedTimer.current = setTimeout(() => setCopied(null), 2000)
    }
    setShareFailed(result === 'failed')
  }, [])

  const report = useCallback(async () => {
    if (reported || !reporting.current.enter()) return
    setReportFailed(false)
    if (await sendReport(`/api/brackets/${bracketId}/report`, withTimeLimit(fetch))) setReported(true)
    else setReportFailed(true)
    reporting.current.leave()
  }, [bracketId, reported])

  return (
    <>
      {/* Nav bar additions (progress + share) */}
      <div style={{
        position: 'sticky', top: 56, zIndex: 40,
        background: 'var(--bg)', borderBottom: '1px solid var(--border)',
        padding: '0 32px', minHeight: 44,
        display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between',
        maxWidth: 1300, margin: '0 auto',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div style={{ width: 100, height: 2, background: 'var(--border)', borderRadius: 2, overflow: 'hidden' }}>
            <div className="bracket-progress" style={{ width: `${pct}%`, height: '100%', background: 'var(--accent)', borderRadius: 2 }} />
          </div>
          <span className="mono" style={{ fontSize: 11, color: 'var(--text3)' }}>{pct}%</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {/* In the sticky bar so it is on screen wherever the Share button is. */}
          <span role="status" aria-live="polite" data-testid="share-msg" className={shareFailed ? undefined : 'sr-only'} style={{ fontSize: 11, color: 'var(--text2)' }}>
            {shareFailed ? 'Copy failed' : copied === 'link' ? 'Link copied' : copied === 'pick' ? 'Result copied' : ''}
          </span>
          <button
            data-testid="share-btn"
            className="share-btn tap"
            onClick={() => share('link')}
            style={{ padding: '5px 14px', background: 'none', color: copied === 'link' ? 'var(--accent)' : 'var(--text2)', border: '1px solid var(--border2)', borderRadius: 4, fontSize: 12, cursor: 'pointer' }}
            aria-label={copied === 'link' ? 'Copied' : 'Share this bracket'}
          >
            {copied === 'link' ? '✓ Copied' : '↑ Share'}
          </button>
          <span role="status" data-testid="report-msg" className={reportFailed ? undefined : 'sr-only'} style={{ fontSize: 11, color: 'var(--text2)' }}>
            {reported ? 'Reported' : reportFailed ? 'That didn’t send. Try again.' : ''}
          </span>
          <button
            data-testid="report-btn"
            className="tap"
            onClick={report}
            style={{ padding: '5px 10px', background: 'none', color: 'var(--text3)', border: 'none', fontSize: 11, cursor: reported ? 'default' : 'pointer' }}
            aria-label={reported ? 'Reported' : 'Report this bracket'}
          >
            {reported ? 'Reported' : 'Report'}
          </button>
        </div>
      </div>

      {/* Champion banner */}
      <div style={{ padding: '0 32px', maxWidth: 1300, margin: '0 auto' }}>
        {/* No status of its own: the last pick moves focus into the panel, which names the champion. */}
        {bracket.champion && (
          <div ref={panelRef} className="champion-in" style={{ marginTop: 16, scrollMarginTop: 112 }}>
            <ChampionPanel
              champion={bracket.champion.name}
              copied={copied === 'pick'}
              onShare={() => share('pick', championShareText(bracket.champion!.name, bracket.title))}
            />
          </div>
        )}
        {decided && crowd && <CrowdPanel bracket={bracket} stats={crowd} />}
      </div>

      <div style={{ padding: '8px 32px 0', maxWidth: 1300, margin: '0 auto' }}>
        <div role="status" className="sr-only" data-testid="busy-msg">{busyMsg}</div>
        <div role="status" className="sr-only" data-testid="new-champion">{newChampion && newChampion.id === bracket.champion?.id && `Champion: ${newChampion.name}`}</div>
        <div role="status" aria-live="polite" data-testid="vote-msg" style={{ fontSize: 13, color: 'var(--text2)' }}>
          {voteMsg}
          {voteMsg && canRetry && (
            <button
              ref={retryRef}
              type="button"
              data-testid="vote-retry"
              className="tap"
              onClick={(e) => { retriedByKey.current = e.detail === 0; retryPick() }}
              style={{ marginLeft: 10, padding: '4px 14px', minHeight: 28, minWidth: 28, background: 'none', color: 'var(--accent)', border: '1px solid var(--accent)', borderRadius: 4, fontSize: 12, cursor: 'pointer' }}
            >
              Try again
            </button>
          )}
        </div>
        {!bracket.champion && !verified && (
          <Turnstile
            key={tsKey}
            autoTest
            onVerify={(t) => { tsToken.current = t || null }}
            onExpire={() => { tsToken.current = null; setTsKey(k => k + 1) }}
            onError={() => { tsToken.current = null; setVoteMsg('Verification didn’t load. Try again.'); setCanRetry(true) }}
          />
        )}
      </div>

      {/* Bracket */}
      <BracketView bracket={bracket} onPick={handlePick} saving={shownSaving} />
    </>
  )
}
