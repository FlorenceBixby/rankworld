'use client'
import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import Link from 'next/link'
import DemoBracket from '@/components/DemoBracket'

export default function Home() {
  return (
    <main style={{ background: 'var(--bg)', minHeight: '100vh' }}>
      <Nav />
      <Hero />
      <HowItWorks />
      <BrowseSection />
      <Footer />
    </main>
  )
}

// ── Nav ───────────────────────────────────────────────────────────────────────

function Nav() {
  return (
    <nav style={{
      position: 'sticky', top: 0, zIndex: 50,
      background: 'rgba(250,250,250,0.85)', backdropFilter: 'blur(12px)',
      borderBottom: '1px solid var(--border)',
      padding: '0 32px', height: 56,
      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    }}>
      <Logo />
      <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
        <Link href="/browse"
          style={{ fontSize: 12, fontFamily: 'monospace', color: 'var(--text2)', textDecoration: 'none', letterSpacing: '0.06em', textTransform: 'uppercase' }}
        >Browse</Link>
        <Link href="/create">
          <motion.button
            whileHover={{ opacity: 0.9 }}
            whileTap={{ scale: 0.97 }}
            style={{ padding: '7px 18px', background: 'var(--accent)', color: '#fff', border: 'none', borderRadius: 4, fontSize: 12, fontWeight: 700, cursor: 'pointer', letterSpacing: '-0.01em' }}
          >
            Create bracket
          </motion.button>
        </Link>
      </div>
    </nav>
  )
}

function Logo() {
  return (
    <Link href="/" style={{ textDecoration: 'none' }}>
      <span style={{ fontSize: 16, fontWeight: 800, letterSpacing: '-0.01em', color: 'var(--text)' }}>
        RANK<span style={{ color: 'var(--accent)' }}>WORLD</span>
      </span>
    </Link>
  )
}

// ── Hero ──────────────────────────────────────────────────────────────────────

function Hero() {
  return (
    <section style={{ maxWidth: 1100, margin: '0 auto', padding: '80px 32px 60px' }}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 60, alignItems: 'center' }}>
        <div>
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
          >
            <div className="mono" style={{ fontSize: 11, color: 'var(--accent)', letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: 24 }}>
              Bracket tournaments for everything
            </div>
            <h1 style={{ fontSize: 72, fontWeight: 900, letterSpacing: '-3px', lineHeight: 0.95, marginBottom: 24, color: 'var(--text)' }}>
              Rank anything.<br />
              <span style={{ color: 'var(--text2)' }}>Settle everything.</span>
            </h1>
            <p style={{ fontSize: 16, color: 'var(--text2)', lineHeight: 1.65, marginBottom: 40, maxWidth: 420 }}>
              Create a bracket tournament for any list. Share it with anyone. Watch the debate play out round by round.
            </p>
            <div style={{ display: 'flex', alignItems: 'center', gap: 24 }}>
              <Link href="/create">
                <motion.button
                  whileHover={{ opacity: 0.92, y: -1 }}
                  whileTap={{ scale: 0.98 }}
                  style={{ padding: '14px 32px', background: 'var(--accent)', color: '#fff', border: 'none', borderRadius: 4, fontSize: 15, fontWeight: 700, cursor: 'pointer', letterSpacing: '-0.01em' }}
                >
                  Create your bracket →
                </motion.button>
              </Link>
              <span className="mono" style={{ fontSize: 11, color: 'var(--text3)', letterSpacing: '0.06em' }}>
                Free · No account needed
              </span>
            </div>
          </motion.div>
        </div>

        <motion.div
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.5, delay: 0.15 }}
          style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 6, padding: 28, overflow: 'hidden' }}
        >
          <div className="mono" style={{ fontSize: 10, color: 'var(--text3)', letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 12 }}>
            Live example — click to pick
          </div>
          <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 20 }}>Best Hip-Hop Albums Ever</div>
          <DemoBracket />
        </motion.div>
      </div>
    </section>
  )
}

// ── How it works ──────────────────────────────────────────────────────────────

function HowItWorks() {
  const steps = [
    { num: '01', title: 'Name it', desc: 'Type a title, pick a size (8 to 64 items), and add your list. Takes about 2 minutes.' },
    { num: '02', title: 'Share it', desc: 'Every bracket gets a unique link. Send it to friends or post it anywhere. No sign-up needed to play.' },
    { num: '03', title: 'See results', desc: 'Pick your way through every round. See the final ranking when the last match is played.' },
  ]

  return (
    <section style={{ maxWidth: 1100, margin: '0 auto', padding: '60px 32px 80px' }}>
      <div className="mono" style={{ fontSize: 10, color: 'var(--text3)', letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: 40 }}>
        How it works
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 24 }}>
        {steps.map((s, i) => (
          <motion.div
            key={s.num}
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ delay: i * 0.1, duration: 0.4 }}
            style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 6, padding: 32 }}
          >
            <div className="mono" style={{ fontSize: 11, color: 'var(--accent)', letterSpacing: '0.1em', marginBottom: 16 }}>{s.num}</div>
            <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 10 }}>{s.title}</div>
            <p style={{ fontSize: 13, color: 'var(--text2)', lineHeight: 1.65, margin: 0 }}>{s.desc}</p>
          </motion.div>
        ))}
      </div>
    </section>
  )
}

// ── Browse section ────────────────────────────────────────────────────────────

function BrowseSection() {
  return (
    <section style={{ borderTop: '1px solid var(--border)', background: 'var(--surface)', padding: '48px 32px' }}>
      <div style={{ maxWidth: 1100, margin: '0 auto', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div>
          <div style={{ fontSize: 20, fontWeight: 800, marginBottom: 8 }}>See what others are ranking</div>
          <p style={{ fontSize: 14, color: 'var(--text2)', margin: 0 }}>Movies, music, sports, food — browse public brackets from the community.</p>
        </div>
        <Link href="/browse">
          <motion.button
            whileHover={{ borderColor: 'var(--text2)' }}
            style={{ padding: '10px 24px', background: 'none', color: 'var(--text2)', border: '1px solid var(--border2)', borderRadius: 4, fontSize: 13, fontWeight: 500, cursor: 'pointer' }}
          >
            Browse brackets →
          </motion.button>
        </Link>
      </div>
    </section>
  )
}

// ── Footer ────────────────────────────────────────────────────────────────────

function Footer() {
  return (
    <footer style={{ borderTop: '1px solid var(--border)', padding: '24px 32px' }}>
      <div style={{ maxWidth: 1100, margin: '0 auto', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <Logo />
        <span className="mono" style={{ fontSize: 10, color: 'var(--text3)', letterSpacing: '0.08em' }}>
          rankworld.net
        </span>
      </div>
    </footer>
  )
}
