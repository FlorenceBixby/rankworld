import { describe, it, expect, vi, beforeEach } from 'vitest'
import { bracketPath, slugify, tokenFromSlug } from '@/lib/slug'

// The page is rendered by Next.js; only its metadata function is exercised here.
const rows = [{ title: 'Best Fast Food Chains in America', share_token: 'eZ-xH_xqoZ', updated_at: 1797342399 }]
const stored = { ...rows[0], data: JSON.stringify({ title: rows[0].title, category: 'Food', size: 16, champion: null }) }
vi.mock('@cloudflare/next-on-pages', () => ({
  getRequestContext: () => ({
    env: {
      DB: {
        prepare: () => ({
          all: async () => ({ results: rows }),
          bind: (key: string) => ({ first: async () => (key === rows[0].share_token ? stored : null) }),
        }),
      },
    },
  }),
}))

describe('slugify', () => {
  it('makes a readable lowercase slug', () => {
    expect(slugify('Best Fast Food Chains in America')).toBe('best-fast-food-chains-in-america')
    expect(slugify("  Sgt. Pepper's & Pelé!  ")).toBe('sgt-peppers-pele')
  })

  it('stays short and never ends on a dash', () => {
    const s = slugify('word '.repeat(40))
    expect(s.length).toBeLessThanOrEqual(60)
    expect(s.endsWith('-')).toBe(false)
  })

  it('is empty for a title with no Latin letters or digits', () => {
    expect(slugify('最高のピザ')).toBe('')
  })
})

describe('bracketPath and tokenFromSlug', () => {
  it('round-trips a token that contains dashes and underscores', () => {
    const path = bracketPath('Best Pizza', 'a-b_c-d_e-')
    expect(path).toBe('/b/best-pizza-a-b_c-d_e-')
    expect(tokenFromSlug(path.slice(3))).toBe('a-b_c-d_e-')
  })

  it('falls back to the bare token when the title has no slug', () => {
    expect(bracketPath('🍕🍕', 'abcdefghij')).toBe('/b/abcdefghij')
  })

  it('leaves old bare-token and id links alone', () => {
    expect(tokenFromSlug('PvUjXbGw4l')).toBeNull()
    expect(tokenFromSlug('Rb1TDeUkefvI')).toBeNull()
  })
})

describe('sitemap', () => {
  beforeEach(() => vi.resetModules())

  it('lists the slug address of each bracket', async () => {
    const { GET } = await import('../../app/sitemap.xml/route')
    const xml = await (await GET()).text()
    expect(xml).toContain('<loc>https://rankworld.net/b/best-fast-food-chains-in-america-eZ-xH_xqoZ</loc>')
  })
})

describe('bracket page address', () => {
  const canonical = 'https://rankworld.net/b/best-fast-food-chains-in-america-eZ-xH_xqoZ'

  it.each(['eZ-xH_xqoZ', 'best-fast-food-chains-in-america-eZ-xH_xqoZ', 'old-title-eZ-xH_xqoZ'])(
    'finds the bracket from %s and names the slug address as canonical',
    async token => {
      const { generateMetadata } = await import('../../app/b/[token]/page')
      const meta = await generateMetadata({ params: Promise.resolve({ token }) })
      expect(meta.alternates?.canonical).toBe(canonical)
    },
  )

  it('does not find a bracket for an unknown token', async () => {
    const { generateMetadata } = await import('../../app/b/[token]/page')
    const meta = await generateMetadata({ params: Promise.resolve({ token: 'best-pizza-0000000000' }) })
    expect(meta.title).toContain('not found')
  })
})
