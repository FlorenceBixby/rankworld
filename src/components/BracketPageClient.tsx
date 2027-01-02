'use client'
import { useState, useCallback, useRef, useEffect } from 'react'
import Turnstile from '@/components/Turnstile'
import Link from 'next/link'
import type { BracketData, Team } from '@/lib/types'
import { bracketProgress } from '@/lib/bracket'
import { sendPick, type PickInput } from '@/lib/pickflow'
import { championShareText, shareLink } from '@/lib/share'
import {
  announce, endSave, fetchLatest, focusPanel, focusWasLost, goesAway, keepRead, keepSaved, latestOf, mayBeStale,
  noAnswer, oneAtATime, pickedIn, readAfterBurst, saveInTurn, sendReport, showAfter, startSave, watchSaved, withTimeLimit,
} from '@/lib/pickui'
import { RESULT_LOOK_MS, tapGuard } from '@/lib/tapguard'
import ChampionPanel from '@/components/ChampionPanel'
import BracketView, { type Again } from '@/components/BracketView'
import CrowdPanel from '@/components/CrowdPanel'
import type { CrowdStats } from '@/lib/crowd'

interface Props {
  initialBracket: BracketData
  bracketId: string
  shareToken: string
  /** Whether visitors each fill in their own copy, so there is a crowd to compare with. */
  crowdStats?: boolean
}

const UNSEEN = 'That match was off screen. Press again to pick.'
const FORGOT = 'Your earlier picks weren’t kept. If this browser blocks cookies, allow them for this site and pick again.'
const isPress = (key: string) => key === 'Enter' || key === ' '
/** When something was pressed, which can be a while before the page hears of it. */
const madeAt = (e: Event) => Math.min(e.timeStamp || Infinity, performance.now())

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
  // The picks tapped and not saved yet, first the one on its way to the server.
  const taps = useRef<PickInput[]>([])
  const [saving, setSaving] = useState<PickInput[] | null>(null)
  // What to say about a tap that isn't counted. It goes after a while, as nothing else would clear it.
  const [busyMsg, setBusyMsg] = useState('')
  useEffect(() => goesAway(busyMsg, () => setBusyMsg('')), [busyMsg])
  // Holds back a second tap or key that would land on what the page has just moved there.
  const guard = useRef(tapGuard())
  const heard = (e: React.SyntheticEvent) => madeAt(e.nativeEvent)
  const holdBack = (e: Pick<Event, 'target' | 'preventDefault' | 'stopPropagation'>, say = true) => {
    e.preventDefault()
    e.stopPropagation()
    const on = say && (e.target as HTMLElement).closest('[data-testid="vote-slot"], button, a')
    if (!on) return
    // On the result "wasn’t counted" could be read as the pick.
    setBusyMsg(on.matches('a') ? 'The second press came too quickly, so the link wasn’t opened.'
      : on.matches('button') ? 'The second press came too quickly and wasn’t counted.' : 'That came too quickly and wasn’t counted.')
  }
  // A press outside this page's own part counts for that too. Between a pick being shown as saved and focus moving
  // on, nothing has focus, so a key goes to the whole document. And the links at the top and the foot can come under
  // a finger as well.
  const pageRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const outside = (e: Event) => !pageRef.current?.contains(e.target as Node)
    const key = (e: KeyboardEvent) => { if (isPress(e.key) && outside(e)) guard.current.stopsKey(document.activeElement, madeAt(e), e.repeat) }
    const down = (e: PointerEvent) => { if (outside(e)) guard.current.press(e.clientX, e.clientY, madeAt(e), performance.now()) }
    const click = (e: MouseEvent) => { if (e.detail && outside(e) && guard.current.stopsTap(false)) holdBack(e) }
    window.addEventListener('keydown', key, true)
    window.addEventListener('pointerdown', down, true)
    window.addEventListener('click', click, true)
    return () => {
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('pointerdown', down, true)
      window.removeEventListener('click', click, true)
    }
  }, [])
  // The sign waits a moment, so a quick save doesn't flicker.
  const [shownSaving, setShownSaving] = useState<PickInput[] | null>(null)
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
    const shownNow = latestOf(initialBracket)
    void fetchLatest(`/api/brackets/${bracketId}`, shownNow, data => keepRead(initialBracket, shownNow, data), fetch)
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
    guard.current.moved(performance.now(), document.activeElement, RESULT_LOOK_MS)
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

  const savePick = useCallback(async (pick: PickInput): Promise<boolean> => {
    setVoteMsg(null)
    setNewChampion(null)
    setCanRetry(false)
    lastPick.current = pick
    // As it is now, not when the answer comes: by then another save's answer can have put picks on screen.
    const hadPicks = bracketProgress(latestOf(initialBracket)).done > 0
    try {
      const number = startSave(initialBracket)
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
        // Where each visitor has their own copy, only the cookie says whose picks they are. A new visitor can't have
        // had picks on screen, so then the cookie is gone and those picks with it.
        setVoteMsg(crowdStats && out.newVisitor && hadPicks ? FORGOT : null)
        return true
      }
      if (out.unanswered) noAnswer(initialBracket)
      // A spent (or never-delivered) widget token cannot be reused: treat the visitor as not yet
      // verified and remount the widget so Try again has a fresh token waiting.
      if (out.widget || out.tokenSpent) { verifiedRef.current = false; setVerified(false); tsToken.current = null; setTsKey(k => k + 1) }
      setVoteMsg(out.message)
      setCanRetry(out.retryable)
      return false
    } finally {
      endSave(initialBracket)
    }
  }, [bracketId, waitForToken, initialBracket, crowdStats])

  const handlePick = useCallback((side: PickInput['side'], round: number, matchIdx: number, winner: Team) => {
    const pick: PickInput = { side, round, matchIdx, winner }
    return saveInTurn(taps.current, pick, {
      changed: waiting => setSaving(waiting.length ? waiting : null),
      refused: () => setBusyMsg('Still saving your last pick. That tap wasn’t counted.'),
      dropped: () => setBusyMsg('Taps made after it weren’t counted.'),
    }, savePick)
  }, [savePick])

  // For a moment after a pick is saved the page still shows its match as open. A second tap then must not
  // send the pick again, nor change it to the other entry.
  const tapPick = useCallback((side: PickInput['side'], round: number, matchIdx: number, winner: Team) => {
    setBusyMsg(said => said === UNSEEN ? '' : said)
    const done = pickedIn(latestOf(initialBracket), { side, round, matchIdx })
    if (!done) void handlePick(side, round, matchIdx, winner)
    else if (done.id !== winner.id) setBusyMsg('That match was just saved. That tap wasn’t counted.')
  }, [handlePick, initialBracket])

  const againRef = useRef<Again>(null)
  const retryPick = useCallback((byKey: boolean, spot: { x: number; y: number }) => {
    const p = lastPick.current
    if (!p) { retriedByKey.current = false; setVoteMsg(null); setCanRetry(false); tsToken.current = null; setTsKey(k => k + 1); return }
    againRef.current?.sent(p.winner.id, byKey, byKey ? undefined : spot)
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
    if (document.activeElement !== document.body) return
    document.querySelector<HTMLElement>('[data-testid="vote-slot"]')?.focus()
    guard.current.moved(performance.now(), document.activeElement)
  }, [bracket])

  // Picks that were on their way together: once the last has its answer, show what the site has.
  useEffect(() => readAfterBurst(initialBracket, `/api/brackets/${bracketId}`, (was, is) => {
    if (is.champion?.id !== was.champion?.id) setNewChampion(is.champion)
    // Without a champion the panel goes away. Focus that was in it moves on to a slot, as after Try again.
    if (!is.champion && panelRef.current?.contains(document.activeElement)) retriedByKey.current = true
  }, withTimeLimit(fetch)), [initialBracket, bracketId])

  const [shareFailed, setShareFailed] = useState(false)
  useEffect(() => goesAway(shareFailed, () => setShareFailed(false)), [shareFailed])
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

  useEffect(() => goesAway(reportFailed, () => setReportFailed(false)), [reportFailed])
  // Asked once more before it is sent: Report is right beside Share.
  const askRef = useRef<HTMLDialogElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const askReport = useCallback(() => {
    if (reported || askRef.current?.open) return
    askRef.current?.showModal()
    cancelRef.current?.focus()
  }, [reported])
  const closeAsk = useCallback(() => {
    askRef.current?.close()
    guard.current.moved(performance.now(), document.activeElement)
  }, [])
  const report = useCallback(async () => {
    closeAsk()
    if (reported || !reporting.current.enter()) return
    setReportFailed(false)
    if (await sendReport(`/api/brackets/${bracketId}/report`, withTimeLimit(fetch))) setReported(true)
    else setReportFailed(true)
    reporting.current.leave()
  }, [bracketId, reported, closeAsk])

  return (
    <div
      ref={pageRef}
      className="bracket-page"
      onPointerDownCapture={e => guard.current.press(e.clientX, e.clientY, heard(e), performance.now())}
      onKeyDownCapture={e => { if (isPress(e.key) && guard.current.stopsKey(document.activeElement, heard(e), e.repeat)) holdBack(e, !e.repeat) }}
      // A repeated tap doesn't take focus either, from what the page has just given it to.
      onMouseDownCapture={e => { if (guard.current.stopsTap(false)) e.preventDefault() }}
      onClickCapture={e => {
        const entry = (e.target as HTMLElement).closest('[data-testid="vote-slot"]')
        // A click with no pointer behind it (detail 0) comes from a key or a screen reader.
        if (e.detail === 0 ? guard.current.stopsKey(entry ?? document.activeElement, heard(e)) : guard.current.stopsTap(!!entry)) holdBack(e)
      }}
    >
      {/* Nav bar additions (progress + share) */}
      <div className="bar" style={{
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
          <button
            data-testid="share-btn"
            className="share-btn tap"
            onClick={() => share('link')}
            style={{ padding: '5px 14px', background: 'none', color: copied === 'link' ? 'var(--accent)' : 'var(--text2)', border: '1px solid var(--border2)', borderRadius: 4, fontSize: 12, cursor: 'pointer' }}
            aria-label={copied === 'link' ? 'Copied' : 'Share this bracket'}
          >
            {copied === 'link' ? '✓ Copied' : '↑ Share'}
          </button>
          <button
            data-testid="report-btn"
            className="tap"
            onClick={askReport}
            aria-haspopup={reported ? undefined : 'dialog'}
            style={{ minWidth: 76, padding: '5px 10px', background: 'none', color: 'var(--text3)', border: 'none', fontSize: 11, cursor: reported ? 'default' : 'pointer' }}
            aria-label={reported ? 'Reported' : 'Report this bracket'}
          >
            {reported ? 'Reported' : 'Report'}
          </button>
        </div>
      </div>

      <dialog ref={askRef} className="ask" aria-labelledby="ask-report">
        <p id="ask-report">Report this bracket?</p>
        <div>
          <button type="button" className="tap" data-testid="report-send" onClick={report}>Report</button>
          <button type="button" className="tap" data-testid="report-cancel" ref={cancelRef} onClick={closeAsk}>Cancel</button>
        </div>
      </dialog>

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

      <div role="status" className="sr-only" data-testid="new-champion">{newChampion && newChampion.id === bracket.champion?.id && `Champion: ${newChampion.name}`}</div>

      {/* What comes and goes lies over the bottom of the screen, so the bracket never moves under a finger.
          It is read and reached before the bracket, and shown after it (see .notes). */}
      <div className="notes">
        <div>
          <div role="status" data-testid="busy-msg" className="note">{busyMsg}</div>
          <div role="status" aria-live="polite" data-testid="share-msg" className={shareFailed ? 'note' : 'sr-only'}>
            {shareFailed ? 'Copy failed' : copied === 'link' ? 'Link copied' : copied === 'pick' ? 'Result copied' : ''}
          </div>
          <div role="status" data-testid="report-msg" className={reportFailed ? 'note' : 'sr-only'}>
            {reported ? 'Reported' : reportFailed ? 'That didn’t send. Try again.' : ''}
          </div>
          <div role="status" aria-live="polite" data-testid="vote-msg" className="note">
            {voteMsg}
            {voteMsg && canRetry && (
              <button
                ref={retryRef}
                type="button"
                data-testid="vote-retry"
                className="tap"
                onClick={(e) => { retriedByKey.current = e.detail === 0; guard.current.moved(performance.now()); retryPick(e.detail === 0, { x: e.clientX, y: e.clientY }) }}
                style={{ marginLeft: 10, padding: '4px 14px', minHeight: 28, minWidth: 28, background: 'none', color: 'var(--accent)', border: '1px solid var(--accent)', borderRadius: 4, fontSize: 12, cursor: 'pointer' }}
              >
                Try again
              </button>
            )}
          </div>
          <div data-testid="human-check">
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
        </div>
      </div>

      {/* Bracket */}
      <div style={{ position: 'relative' }}>
        {pct === 0 && <p className="first-hint">Tap the one you like better.</p>}
        <BracketView bracket={bracket} onPick={tapPick} saving={shownSaving} guard={guard.current} again={againRef} onUnseen={() => announce(setBusyMsg, UNSEEN)} />
      </div>
    </div>
  )
}
