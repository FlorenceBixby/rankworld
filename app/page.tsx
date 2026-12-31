import type { Metadata } from 'next'
import Link from 'next/link'
import HomeHero from '@/components/HomeHero'
import { Nav, Logo } from '@/components/Nav'
import { OG_IMAGE } from '@/lib/site'
import { HOME_FEATURED } from '@/lib/featured'
import { bracketPath } from '@/lib/slug'

export const metadata: Metadata = {
  title: 'Rankworld — Rank anything. Settle everything.',
  description: 'Create bracket tournaments for anything. Share them with friends. See what wins.',
  alternates: { canonical: '/' },
  openGraph: {
    title: 'Rankworld — Rank anything. Settle everything.',
    description: 'Create bracket tournaments for anything. Share them with friends. See what wins.',
    type: 'website',
    siteName: 'Rankworld',
    images: [OG_IMAGE],
  },
}

export default function Home() {
  return (
    <main style={{ background: 'var(--bg)', minHeight: '100vh' }}>
      <Nav />
      <HomeHero />
      <FeaturedSection />
      <HowItWorks />
      <BrowseSection />
      <Footer />
    </main>
  )
}

// ── Featured brackets ─────────────────────────────────────────────────────────

function FeaturedSection() {
  return (
    <section aria-labelledby="featured-heading" style={{ maxWidth: 1100, margin: '0 auto', padding: '0 32px 20px' }}>
      <h2 id="featured-heading" className="mono" style={{ fontSize: 10, fontWeight: 400, color: 'var(--text3)', letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: 20 }}>
        Featured brackets
      </h2>
      <ul style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(280px, 100%), 1fr))', gap: 16, listStyle: 'none', margin: 0, padding: 0 }}>
        {HOME_FEATURED.map((b) => (
          <li key={b.shareToken}>
            <Link
              href={bracketPath(b.title, b.shareToken)}
              prefetch={false}
              className="browse-card"
              data-testid="home-featured-card"
              style={{ display: 'block', height: '100%', padding: 20, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 4, textDecoration: 'none' }}
            >
              <div className="mono" style={{ fontSize: 10, color: 'var(--text3)', letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 8 }}>
                {b.category} · {b.size} teams
              </div>
              <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text)', lineHeight: 1.3 }}>{b.title}</div>
            </Link>
          </li>
        ))}
      </ul>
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
      <h2 className="mono" style={{ fontSize: 10, fontWeight: 400, color: 'var(--text3)', letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: 40 }}>
        How it works
      </h2>
      <div className="how-grid">
        {steps.map((s) => (
          <div
            key={s.num}
            style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 6, padding: 32 }}
          >
            <div className="mono" style={{ fontSize: 11, color: 'var(--accent)', letterSpacing: '0.1em', marginBottom: 16 }}>{s.num}</div>
            <h3 style={{ fontSize: 16, fontWeight: 700, marginBottom: 10 }}>{s.title}</h3>
            <p style={{ fontSize: 13, color: 'var(--text2)', lineHeight: 1.65, margin: 0 }}>{s.desc}</p>
          </div>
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
          <h2 style={{ fontSize: 20, fontWeight: 800, marginBottom: 8 }}>See what others are ranking</h2>
          <p style={{ fontSize: 14, color: 'var(--text2)', margin: 0 }}>Movies, music, sports, food — browse public brackets from the community.</p>
        </div>
        <Link href="/browse"
          style={{ padding: '10px 24px', background: 'none', color: 'var(--text2)', border: '1px solid var(--border2)', borderRadius: 4, fontSize: 13, fontWeight: 500, textDecoration: 'none' }}
        >
          Browse brackets →
        </Link>
      </div>
    </section>
  )
}

// ── Footer ────────────────────────────────────────────────────────────────────

function Footer() {
  return (
    <footer style={{ borderTop: '1px solid var(--border)', padding: '24px 32px' }}>
      <div style={{ maxWidth: 1100, margin: '0 auto', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', columnGap: 24 }}>
        <Logo />
        {/* Plain links: these two are files in public/, not pages of the app. */}
        <div style={{ display: 'flex', gap: 24 }}>
          <a href="/privacy" className="footer-link">Privacy</a>
          <a href="/terms" className="footer-link">Terms</a>
        </div>
        <span className="mono" style={{ fontSize: 10, color: 'var(--text3)', letterSpacing: '0.08em' }}>
          rankworld.net
        </span>
      </div>
    </footer>
  )
}
