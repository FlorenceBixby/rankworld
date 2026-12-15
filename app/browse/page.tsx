import type { Metadata } from 'next'
import { getRequestContext } from '@cloudflare/next-on-pages'
import type { Env, BracketSummary } from '@/lib/types'
import { Nav } from '@/components/Nav'
import BrowseGrid from '@/components/BrowseGrid'
import Link from 'next/link'

export const metadata: Metadata = {
  title: 'Browse Brackets — Rankworld',
  description: 'Browse bracket tournaments across sports, movies, music, food, and more. See what the crowd picks.',
  openGraph: {
    title: 'Browse Brackets — Rankworld',
    description: 'Browse bracket tournaments across sports, movies, music, food, and more.',
    type: 'website',
  },
}

async function getBrackets(): Promise<BracketSummary[]> {
  try {
    const env = getRequestContext().env as unknown as Env
    const rows = await env.DB.prepare(
      'SELECT id, title, category, size, share_token, created_at FROM brackets WHERE is_public = 1 ORDER BY created_at DESC LIMIT 20'
    ).all()
    return rows.results as BracketSummary[]
  } catch {
    return []
  }
}

export default async function BrowsePage() {
  const brackets = await getBrackets()

  return (
    <div style={{ background: 'var(--bg)', minHeight: '100vh' }}>
      <Nav />
      <div style={{ maxWidth: 900, margin: '0 auto', padding: '48px 32px' }}>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 40 }}>
          <h1 style={{ fontSize: 28, fontWeight: 900, letterSpacing: '-0.5px' }}>Browse brackets</h1>
          <span className="mono" style={{ fontSize: 11, color: 'var(--text3)', letterSpacing: '0.08em' }}>
            {brackets.length} public
          </span>
        </div>

        {brackets.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '80px 0' }}>
            <div style={{ fontSize: 16, color: 'var(--text2)', marginBottom: 20 }}>No brackets yet.</div>
            <Link href="/create" style={{ color: 'var(--accent)', fontSize: 14 }}>Create the first one →</Link>
          </div>
        ) : (
          <BrowseGrid brackets={brackets} />
        )}
      </div>
    </div>
  )
}
