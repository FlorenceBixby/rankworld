import Link from 'next/link'
import DemoBracket from '@/components/DemoBracket'

export default function HomeHero() {
  return (
    <section style={{ maxWidth: 1100, margin: '0 auto', padding: '80px 32px 60px' }}>
      <div className="hero-grid">
        <div>
          <div>
            <div className="mono" style={{ fontSize: 11, color: 'var(--accent)', letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: 24 }}>
              Bracket tournaments for everything
            </div>
            <h1 className="hero-h1">
              Rank anything.<br />
              <span style={{ color: 'var(--text2)' }}>Settle everything.</span>
            </h1>
            <p style={{ fontSize: 16, color: 'var(--text2)', lineHeight: 1.65, marginBottom: 40, maxWidth: 420 }}>
              Create a bracket tournament for any list. Share it with anyone. Watch the debate play out round by round.
            </p>
            <div style={{ display: 'flex', alignItems: 'center', gap: 24 }}>
              <Link
                href="/create"
                data-testid="hero-create-cta"
                className="hero-cta"
                style={{ display: 'inline-block', padding: '14px 32px', background: 'var(--accent)', color: '#fff', borderRadius: 4, fontSize: 15, fontWeight: 700, textDecoration: 'none', letterSpacing: '-0.01em' }}
              >
                Create your bracket →
              </Link>
              <span className="mono" style={{ fontSize: 11, color: 'var(--text3)', letterSpacing: '0.06em' }}>
                Free · No account needed
              </span>
            </div>
          </div>
        </div>

        <div
          className="hero-demo-in"
          style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 6, padding: 28, overflow: 'hidden' }}
        >
          <div className="mono" style={{ fontSize: 10, color: 'var(--text3)', letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 12 }}>
            Live example — click to pick
          </div>
          <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 20 }}>Best Hip-Hop Albums Ever</div>
          <DemoBracket />
        </div>
      </div>
    </section>
  )
}
