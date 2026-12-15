'use client'
import { motion } from 'framer-motion'
import Link from 'next/link'
import type { BracketSummary } from '@/lib/types'

export default function BrowseGrid({ brackets }: { brackets: BracketSummary[] }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 16 }}>
      {brackets.map((b, i) => (
        <motion.div
          key={b.id}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: i * 0.05, duration: 0.3 }}
        >
          <Link href={`/b/${b.share_token}`} style={{ textDecoration: 'none' }} data-testid="bracket-card">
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
  )
}
