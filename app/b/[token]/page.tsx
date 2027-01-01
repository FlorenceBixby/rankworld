import { cache } from 'react'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getRequestContext } from '@cloudflare/next-on-pages'
import type { Env, BracketData, BracketRow } from '@/lib/types'
import { Nav } from '@/components/Nav'
import BracketPageClient from '@/components/BracketPageClient'
import LegalFooter from '@/components/LegalFooter'
import { OG_IMAGE, SITE_URL } from '@/lib/site'
import { CARD_HEIGHT, CARD_WIDTH, cardAlt, cardOf, cardPath } from '@/lib/ogcard'
import { headers } from 'next/headers'
import { replayPicks } from '@/lib/bracket'
import { getSessionToken } from '@/lib/session'
import { bracketPath, tokenFromSlug } from '@/lib/slug'

interface Props {
  params: Promise<{ token: string }>
}

// One lookup per request, shared by the page and its metadata.
const findBracket = cache(async (token: string): Promise<BracketRow | null> => {
  const env = getRequestContext().env as unknown as Env
  const find = (key: string) => env.DB.prepare('SELECT * FROM brackets WHERE id = ? OR share_token = ?')
    .bind(key, key)
    .first() as Promise<BracketRow | null>
  const row = await find(token)
  if (row) return row
  const fromSlug = tokenFromSlug(token)
  return fromSlug ? find(fromSlug) : null
})

async function getBracket(token: string, forVisitor = false): Promise<{ data: BracketData; row: BracketRow } | null> {
  try {
    const env = getRequestContext().env as unknown as Env
    const row = await findBracket(token)
    if (!row) return null
    let data: BracketData = JSON.parse(row.data)
    // Featured brackets are shared starting points; show only this visitor's own picks.
    if (forVisitor && row.owner_session === 'featured') {
      const h = await headers()
      const session = getSessionToken(new Request('http://x', { headers: { cookie: h.get('cookie') ?? '' } }))
      if (session) {
        const { results } = await env.DB.prepare(
          'SELECT side, round, match_idx, winner_id FROM votes WHERE bracket_id = ? AND session = ?'
        ).bind(row.id, session).all()
        data = replayPicks(data, results ?? [])
      }
    }
    return { data, row }
  } catch {
    return null
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { token } = await params
  const result = await getBracket(token)
  if (!result) return { title: 'Bracket not found — Rankworld' }

  const { data, row } = result
  const url = `${SITE_URL}${bracketPath(row.title, row.share_token)}`
  const champion = data.champion ? ` · Champion: ${data.champion.name}` : ''
  // The bracket's own share picture, drawn by workers/og. Brackets that aren't listed keep the site's.
  const card = cardOf(row, data)
  const image = card
    ? { url: cardPath(row.share_token, card), width: CARD_WIDTH, height: CARD_HEIGHT, alt: cardAlt(card) }
    : OG_IMAGE
  return {
    title: `${data.title} — Rankworld`,
    description: `${data.category} bracket with ${data.size} teams. Play along and see how your picks compare.${champion}`,
    alternates: { canonical: url },
    openGraph: {
      title: `${data.title} — Rankworld`,
      description: `${data.category} bracket tournament. Can you pick the winner?`,
      type: 'website',
      url,
      siteName: 'Rankworld',
      images: [image],
    },
    twitter: { card: 'summary_large_image', title: `${data.title} — Rankworld`, images: [image] },
  }
}

export default async function BracketPage({ params }: Props) {
  const { token } = await params
  const result = await getBracket(token, true)
  // Next.js sends the title and description after <body> if the page is ready before they are, and
  // some readers only look in <head>. They wait on the same lookup and then need no more I/O, so
  // they are ready once this timer fires. Goes with the move off Next.js.
  await new Promise(resolve => setTimeout(resolve, 0))
  if (!result) notFound()

  const { data, row } = result

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: data.title,
    url: `${SITE_URL}${bracketPath(row.title, row.share_token)}`,
    numberOfItems: data.size,
    itemListElement: (data.left[0] ?? [])
      .concat(data.right[0] ?? [])
      .flatMap(m => [m.top, m.bottom])
      .filter((t): t is NonNullable<typeof t> => !!t)
      .sort((a, b) => a.seed - b.seed)
      .map((t, i) => ({ '@type': 'ListItem', position: i + 1, name: t.name })),
  }

  return (
    <div style={{ background: 'var(--bg)', minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
      <Nav />
      <main style={{ flex: '1 0 auto' }}>
      {/* Visible to crawlers — server-rendered bracket header */}
      <div style={{ padding: '32px 32px 0', maxWidth: 1300, margin: '0 auto' }}>
        <div className="mono" style={{ fontSize: 10, color: 'var(--text3)', letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: 6 }}>
          {data.category} · {data.size} teams
        </div>
        <h1 style={{ fontSize: 28, fontWeight: 900, letterSpacing: '-0.5px' }}>{data.title}</h1>
      </div>
      {/* Interactive voting — client component */}
      <BracketPageClient
        initialBracket={data}
        bracketId={row.id}
        shareToken={row.share_token}
        crowdStats={row.owner_session === 'featured'}
      />
      </main>
      <LegalFooter />
    </div>
  )
}
