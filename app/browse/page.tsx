import type { Metadata } from 'next'
import { getRequestContext } from '@cloudflare/next-on-pages'
import type { Env } from '@/lib/types'
import { Nav } from '@/components/Nav'
import BrowseGrid from '@/components/BrowseGrid'
import CategoryFilter from '@/components/CategoryFilter'
import LegalFooter from '@/components/LegalFooter'
import { listBrowseBrackets, parseCategory } from '@/lib/categories'
import Link from 'next/link'
import { OG_IMAGE } from '@/lib/site'

export const metadata: Metadata = {
  title: 'Browse Brackets — Rankworld',
  description: 'Browse bracket tournaments across sports, movies, music, food, and more. See what the crowd picks.',
  alternates: { canonical: '/browse' },
  openGraph: {
    title: 'Browse Brackets — Rankworld',
    description: 'Browse bracket tournaments across sports, movies, music, food, and more.',
    type: 'website',
    images: [OG_IMAGE],
  },
}

async function getBrackets(category: string | null) {
  try {
    const env = getRequestContext().env as unknown as Env
    return await listBrowseBrackets(env.DB, category)
  } catch {
    return { brackets: [], categories: [] }
  }
}

export default async function BrowsePage({ searchParams }: { searchParams: Promise<{ category?: string | string[] }> }) {
  const category = parseCategory((await searchParams).category)
  const { brackets, categories } = await getBrackets(category)

  return (
    <div style={{ background: 'var(--bg)', minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <Nav />
      <main style={{ flex: '1 0 auto', width: '100%', maxWidth: 900, margin: '0 auto', padding: '48px 32px' }}>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 24 }}>
          <h1 style={{ fontSize: 28, fontWeight: 900, letterSpacing: '-0.5px' }}>Browse brackets</h1>
          <span className="mono" style={{ fontSize: 11, color: 'var(--text3)', letterSpacing: '0.08em' }}>
            {brackets.length} {category ? `in ${category}` : 'public'}
          </span>
        </div>

        <CategoryFilter categories={categories} current={category} />

        {brackets.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '80px 0' }}>
            <div style={{ fontSize: 16, color: 'var(--text2)', marginBottom: 20 }}>{category ? `No ${category} brackets yet.` : 'No brackets yet.'}</div>
            <Link href="/create" style={{ color: 'var(--accent)', fontSize: 14 }}>Create the first one →</Link>
          </div>
        ) : (
          <BrowseGrid brackets={brackets} />
        )}
      </main>
      <LegalFooter />
    </div>
  )
}
