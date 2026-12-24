'use client'
import { useState, useCallback, useRef } from 'react'
import Turnstile from '@/components/Turnstile'
import { motion, AnimatePresence } from 'framer-motion'
import Link from 'next/link'
import type { BracketData, Team } from '@/lib/types'
import { bracketProgress } from '@/lib/bracket'
import { sendPick, type PickInput } from '@/lib/pickflow'
import BracketView from '@/components/BracketView'

interface Props {
  initialBracket: BracketData
  bracketId: string
  shareToken: string
}

export default function BracketPageClient({ initialBracket, bracketId, shareToken }: Props) {
  const [bracket, setBracket] = useState<BracketData>(initialBracket)
  const [copied, setCopied] = useState(false)
  const [reported, setReported] = useState(false)
  const { pct } = bracketProgress(bracket)
  // Verification happens once per visitor session: the first pick carries a widget token, then the
  // server remembers this browser (signed cookie) and later picks send none.
  const tsToken = useRef<string | null>(null)
  const [tsKey, setTsKey] = useState(0)
  const [verified, setVerified] = useState(false)
  const verifiedRef = useRef(false)
  const voting = useRef(false)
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

  const handlePick = useCallback(async (
    side: 'left' | 'right' | 'finals',
    round: number,
    matchIdx: number,
    winner: Team
  ) => {
    if (voting.current) return
    voting.current = true
    setVoteMsg(null)
    setCanRetry(false)
    const pick: PickInput = { side, round, matchIdx, winner }
    lastPick.current = pick
    try {
      const out = await sendPick({
        url: `/api/brackets/${bracketId}`,
        pick,
        verified: verifiedRef.current,
        takeToken: waitForToken,
        freshToken: async () => { tsToken.current = null; setVerified(false); setTsKey(k => k + 1); return waitForToken() },
        fetchFn: fetch,
      })
      if (out.kind === 'saved') {
        verifiedRef.current = true
        setVerified(true)
        if (out.bracket) setBracket(out.bracket)
        setVoteMsg(null)
      } else {
        // A spent (or never-delivered) widget token cannot be reused: treat the visitor as not yet
        // verified and remount the widget so Try again has a fresh token waiting.
        if (out.widget || out.tokenSpent) { verifiedRef.current = false; setVerified(false); tsToken.current = null; setTsKey(k => k + 1) }
        setVoteMsg(out.message)
        setCanRetry(out.retryable)
      }
    } finally {
      voting.current = false
    }
  }, [bracketId, waitForToken])

  const retryPick = useCallback(() => {
    const p = lastPick.current
    if (!p) { setVoteMsg(null); setCanRetry(false); tsToken.current = null; setTsKey(k => k + 1); return }
    handlePick(p.side, p.round, p.matchIdx, p.winner)
  }, [handlePick])

  const share = useCallback(() => {
    navigator.clipboard.writeText(window.location.href).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    })
  }, [])

  const report = useCallback(async () => {
    if (reported) return
    await fetch(`/api/brackets/${bracketId}/report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'other' }),
    })
    setReported(true)
  }, [bracketId, reported])

  return (
    <>
      {/* Nav bar additions (progress + share) */}
      <div style={{
        position: 'sticky', top: 56, zIndex: 40,
        background: 'var(--bg)', borderBottom: '1px solid var(--border)',
        padding: '0 32px', height: 44,
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        maxWidth: 1300, margin: '0 auto',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div style={{ width: 100, height: 2, background: 'var(--border)', borderRadius: 2, overflow: 'hidden' }}>
            <motion.div animate={{ width: `${pct}%` }} style={{ height: '100%', background: 'var(--accent)', borderRadius: 2 }} />
          </div>
          <span className="mono" style={{ fontSize: 11, color: 'var(--text3)' }}>{pct}%</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <motion.button
            data-testid="share-btn"
            onClick={share}
            whileHover={{ borderColor: 'var(--text2)' }}
            style={{ padding: '5px 14px', background: 'none', color: copied ? 'var(--accent)' : 'var(--text2)', border: '1px solid var(--border2)', borderRadius: 4, fontSize: 12, cursor: 'pointer' }}
            aria-label="Copy share link"
          >
            {copied ? '✓ Copied' : '↑ Share'}
          </motion.button>
          <button
            data-testid="report-btn"
            onClick={report}
            style={{ padding: '5px 10px', background: 'none', color: 'var(--text3)', border: 'none', fontSize: 11, cursor: reported ? 'default' : 'pointer' }}
            aria-label="Report this bracket"
          >
            {reported ? 'Reported' : 'Report'}
          </button>
        </div>
      </div>

      {/* Champion banner */}
      <div style={{ padding: '0 32px', maxWidth: 1300, margin: '0 auto' }}>
        <AnimatePresence>
          {bracket.champion && (
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              style={{
                marginTop: 16, display: 'inline-flex', alignItems: 'center', gap: 8,
                padding: '8px 16px', background: 'var(--accent-dim)', border: '1px solid var(--accent)',
                borderRadius: 4, fontSize: 14, fontWeight: 700, color: 'var(--accent)',
              }}
              role="status"
              aria-live="assertive"
            >
              🏆 Champion: {bracket.champion.name}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div style={{ padding: '8px 32px 0', maxWidth: 1300, margin: '0 auto' }}>
        <div role="status" aria-live="polite" data-testid="vote-msg" style={{ fontSize: 13, color: 'var(--text2)' }}>
          {voteMsg}
          {voteMsg && canRetry && (
            <button
              type="button"
              data-testid="vote-retry"
              aria-label="Try the pick again"
              onClick={retryPick}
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
      <BracketView bracket={bracket} onPick={handlePick} />
    </>
  )
}
