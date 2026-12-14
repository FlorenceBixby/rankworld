'use client'
import { useState } from 'react'
import { motion } from 'framer-motion'

const MATCHES = [
  { left: 'Illmatic', right: 'To Pimp a Butterfly' },
  { left: 'The Blueprint', right: 'Ready to Die' },
  { left: 'MBDTF', right: 'Madvillainy' },
  { left: 'Graduation', right: '2001' },
]

export default function DemoBracket() {
  const [picks, setPicks] = useState<Record<number, string>>({})

  function pick(matchIdx: number, team: string) {
    setPicks(p => ({ ...p, [matchIdx]: team }))
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {MATCHES.map((m, i) => {
        const winner = picks[i]
        return (
          <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'stretch' }}>
            {[m.left, m.right].map((team) => {
              const isWinner = winner === team
              const isElim = winner && winner !== team
              return (
                <motion.button
                  key={team}
                  onClick={() => pick(i, team)}
                  whileHover={!winner ? { borderColor: 'var(--accent)', color: 'var(--text)' } : {}}
                  whileTap={!winner ? { scale: 0.98 } : {}}
                  style={{
                    flex: 1, padding: '9px 12px',
                    background: isWinner ? 'var(--accent-dim)' : 'var(--surface2)',
                    border: `1px solid ${isWinner ? 'var(--accent)' : 'var(--border)'}`,
                    borderLeft: isWinner ? '2px solid var(--accent)' : '1px solid var(--border)',
                    borderRadius: 3,
                    color: isWinner ? 'var(--text)' : isElim ? 'var(--text3)' : 'var(--text2)',
                    fontSize: 12, fontWeight: isWinner ? 600 : 400,
                    textDecoration: isElim ? 'line-through' : 'none',
                    cursor: winner ? 'default' : 'pointer',
                    textAlign: 'left',
                    transition: 'all 0.12s',
                  }}
                >
                  {team}
                </motion.button>
              )
            })}
          </div>
        )
      })}
      {Object.keys(picks).length === 4 && (
        <motion.div
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          style={{ marginTop: 8, padding: '10px 14px', background: 'var(--accent-dim)', border: '1px solid var(--accent)', borderRadius: 3, fontSize: 12, color: 'var(--accent)', fontWeight: 600 }}
        >
          🏆 Round 1 complete — <a href="/create" style={{ color: 'var(--accent)' }}>create your own bracket</a>
        </motion.div>
      )}
    </div>
  )
}
