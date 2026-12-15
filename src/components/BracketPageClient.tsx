'use client'
import { useState, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import Link from 'next/link'
import type { BracketData, Team } from '@/lib/types'
import { bracketProgress } from '@/lib/bracket'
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

  const handlePick = useCallback(async (
    side: 'left' | 'right' | 'finals',
    round: number,
    matchIdx: number,
    winner: Team
  ) => {
    const res = await fetch(`/api/brackets/${bracketId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ side, round, matchIdx, winner }),
    })
    if (res.ok) {
      const data = await res.json() as { bracket?: BracketData }
      if (data.bracket) setBracket(data.bracket)
    }
  }, [bracketId])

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

      {/* Bracket */}
      <BracketView bracket={bracket} onPick={handlePick} />
    </>
  )
}
