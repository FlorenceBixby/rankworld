import Link from 'next/link'
import type { BracketSummary } from '@/lib/types'
import { bracketPath } from '@/lib/slug'

// Server-rendered: the entrance and hover effects are CSS (see .browse-card in globals.css),
// so /browse ships no animation library and cards are visible in the first HTML.
export default function BrowseGrid({ brackets }: { brackets: BracketSummary[] }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 16 }}>
      {brackets.map((b, i) => (
        <div key={b.id} className="browse-card-in" style={{ animationDelay: `${Math.min(i, 12) * 50}ms` }}>
          <Link href={bracketPath(b.title, b.share_token)} style={{ textDecoration: 'none' }} data-testid="bracket-card">
            <div
              className="browse-card"
              style={{ padding: 20, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 4, cursor: 'pointer', display: 'block' }}
            >
              <div className="mono" style={{ fontSize: 10, color: 'var(--text3)', letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 8 }}>
                {b.category} · {b.size} teams
              </div>
              <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text)', marginBottom: 12, lineHeight: 1.3 }}>{b.title}</div>
              <div className="mono" style={{ fontSize: 10, color: 'var(--text3)' }}>
                {new Date(b.created_at * 1000).toLocaleDateString()}
              </div>
            </div>
          </Link>
        </div>
      ))}
    </div>
  )
}
