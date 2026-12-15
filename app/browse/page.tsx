'use client'
import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import Link from 'next/link'

interface BracketSummary {
  id: string
  title: string
  category: string
  size: number
  share_token: string
  created_at: number
}

export default function BrowsePage() {
  const [brackets, setBrackets] = useState<BracketSummary[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    fetch('/api/brackets')
      .then(r => r.json())
      .then(d => { const data = d as { brackets?: BracketSummary[] }; setBrackets(data.brackets ?? []); setLoading(false) })
      .catch(() => setLoading(false))
  }, [])

  return (
    <div style={{ background: 'var(--bg)', minHeight: '100vh' }}>
      <nav style={{ padding: '0 32px', height: 56, display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border)', position: 'sticky', top: 0, background: 'rgba(250,250,250,0.85)', backdropFilter: 'blur(12px)', zIndex: 50 }}>
        <Link href="/" style={{ textDecoration: 'none' }}>
          <span style={{ fontSize: 16, fontWeight: 800, color: 'var(--text)' }}>
            RANK<span style={{ color: 'var(--accent)' }}>WORLD</span>
          </span>
        </Link>
        <Link href="/create">
          <motion.button whileHover={{ opacity: 0.9 }}
            style={{ padding: '7px 18px', background: 'var(--accent)', color: '#fff', border: 'none', borderRadius: 4, fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
            Create bracket
          </motion.button>
        </Link>
      </nav>

      <div style={{ maxWidth: 900, margin: '0 auto', padding: '48px 32px' }}>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 40 }}>
          <h1 style={{ fontSize: 28, fontWeight: 900, letterSpacing: '-0.5px' }}>Browse brackets</h1>
          <span className="mono" style={{ fontSize: 11, color: 'var(--text3)', letterSpacing: '0.08em' }}>
            {loading ? '—' : brackets.length} public
          </span>
        </div>

        {loading ? (
          <div style={{ display: 'flex', gap: 6, justifyContent: 'center', padding: 60 }}>
            {[0, 1, 2].map(i => (
              <motion.div key={i} animate={{ opacity: [0.3, 1, 0.3] }} transition={{ repeat: Infinity, duration: 1, delay: i * 0.2 }}
                style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--accent)' }} />
            ))}
          </div>
        ) : brackets.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '80px 0' }}>
            <div style={{ fontSize: 16, color: 'var(--text2)', marginBottom: 20 }}>No brackets yet.</div>
            <Link href="/create" style={{ color: 'var(--accent)', fontSize: 14 }}>Create the first one →</Link>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 16 }}>
            {brackets.map((b, i) => (
              <motion.div key={b.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.05, duration: 0.3 }}
              >
                <Link href={`/b/${b.share_token}`} style={{ textDecoration: 'none' }}>
                  <motion.div
                    whileHover={{ borderColor: 'var(--border2)', y: -2 }}
                    style={{ padding: 20, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 4, cursor: 'pointer', display: 'block' }}
                  >
                    <div className="mono" style={{ fontSize: 10, color: 'var(--text3)', letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 8 }}>
                      {b.category} · {b.size} teams
                    </div>
                    <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text)', marginBottom: 12, lineHeight: 1.3 }}>{b.title}</div>
                    <div className="mono" style={{ fontSize: 10, color: 'var(--text3)' }}>
                      {new Date(b.created_at * 1000).toLocaleDateString()}
                    </div>
                  </motion.div>
                </Link>
              </motion.div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
