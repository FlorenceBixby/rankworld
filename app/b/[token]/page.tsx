'use client'
import { useEffect, useState, useCallback } from 'react'
import { useParams } from 'next/navigation'
import { motion, AnimatePresence } from 'framer-motion'
import Link from 'next/link'
import type { BracketData, Team } from '@/lib/types'
import { bracketProgress } from '@/lib/bracket'
import BracketView from '@/components/BracketView'

type State = 'loading' | 'error' | 'ready'

export default function BracketPage() {
  const { token } = useParams<{ token: string }>()
  const [bracket, setBracket] = useState<BracketData | null>(null)
  const [bracketId, setBracketId] = useState<string | null>(null)
  const [state, setState] = useState<State>('loading')
  const [copied, setCopied] = useState(false)
  const [reported, setReported] = useState(false)

  useEffect(() => {
    fetch(`/api/brackets/${token}`)
      .then(r => r.json())
      .then(d => {
        const data = d as { bracket?: { data: BracketData; id: string } }
        if (data.bracket) {
          setBracket(data.bracket.data)
          setBracketId(data.bracket.id)
          setState('ready')
        } else {
          setState('error')
        }
      })
      .catch(() => setState('error'))
  }, [token])

  const handlePick = useCallback(async (
    side: 'left' | 'right' | 'finals',
    round: number,
    matchIdx: number,
    winner: Team
  ) => {
    if (!bracketId) return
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
    if (!bracketId || reported) return
    await fetch(`/api/brackets/${bracketId}/report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'other' }),
    })
    setReported(true)
  }, [bracketId, reported])

  if (state === 'loading') {
    return (
      <div style={{ background: 'var(--bg)', minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ display: 'flex', gap: 6 }}>
          {[0, 1, 2].map(i => (
            <motion.div key={i} animate={{ opacity: [0.3, 1, 0.3] }} transition={{ repeat: Infinity, duration: 1, delay: i * 0.2 }}
              style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--accent)' }} />
          ))}
        </div>
      </div>
    )
  }

  if (state === 'error' || !bracket) {
    return (
      <div style={{ background: 'var(--bg)', minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: 20, fontWeight: 700, marginBottom: 12 }}>Bracket not found</div>
          <Link href="/" style={{ color: 'var(--accent)' }}>← Back home</Link>
        </div>
      </div>
    )
  }

  const { pct } = bracketProgress(bracket)

  return (
    <div style={{ background: 'var(--bg)', minHeight: '100vh' }}>
      {/* Nav */}
      <nav style={{
        position: 'sticky', top: 0, zIndex: 50,
        background: 'rgba(250,250,250,0.85)', backdropFilter: 'blur(12px)',
        borderBottom: '1px solid var(--border)',
        padding: '0 32px', height: 56,
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      }}>
        <Link href="/" style={{ textDecoration: 'none' }}>
          <span style={{ fontSize: 16, fontWeight: 800, color: 'var(--text)' }}>
            RANK<span style={{ color: 'var(--accent)' }}>WORLD</span>
          </span>
        </Link>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          {/* Progress */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div style={{ width: 80, height: 2, background: 'var(--border)', borderRadius: 2, overflow: 'hidden' }}>
              <motion.div animate={{ width: `${pct}%` }} style={{ height: '100%', background: 'var(--accent)', borderRadius: 2 }} />
            </div>
            <span className="mono" style={{ fontSize: 11, color: 'var(--text3)' }}>{pct}%</span>
          </div>
          <motion.button
            onClick={share}
            whileHover={{ borderColor: 'var(--text2)' }}
            style={{ padding: '7px 16px', background: 'none', color: copied ? 'var(--accent)' : 'var(--text2)', border: '1px solid var(--border2)', borderRadius: 4, fontSize: 12, cursor: 'pointer' }}
          >
            {copied ? '✓ Copied' : '↑ Share'}
          </motion.button>
          <button
            onClick={report}
            style={{ padding: '7px 10px', background: 'none', color: reported ? 'var(--text3)' : 'var(--text3)', border: 'none', fontSize: 11, cursor: reported ? 'default' : 'pointer' }}
            title="Report this bracket"
          >
            {reported ? 'Reported' : 'Report'}
          </button>
        </div>
      </nav>

      {/* Header */}
      <div style={{ padding: '32px 32px 0', maxWidth: 1300, margin: '0 auto' }}>
        <div className="mono" style={{ fontSize: 10, color: 'var(--text3)', letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: 6 }}>
          {bracket.category} · {bracket.size} teams
        </div>
        <h1 style={{ fontSize: 28, fontWeight: 900, letterSpacing: '-0.5px' }}>{bracket.title}</h1>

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
            >
              🏆 Champion: {bracket.champion.name}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Bracket */}
      <BracketView bracket={bracket} onPick={handlePick} />
    </div>
  )
}
