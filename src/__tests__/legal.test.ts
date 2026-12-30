import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { VERIFIED_TTL_SECONDS } from '@/lib/verify'
import { sessionCookie } from '@/lib/session'
import { MIN_SAMPLE } from '@/lib/crowd'
import nextConfig from '../../next.config'
import { buildLegalPages } from '../../scripts/build-legal.mjs'

const root = path.join(__dirname, '../..')
const read = (file: string) => readFileSync(path.join(root, file), 'utf8')
const PAGES = ['privacy', 'terms'] as const
const words = (html: string) => html.replace(/<style>[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ')

describe('privacy and terms pages', () => {
  // This one is meant to fail until the real values are in legal/values.json: the pages must not go
  // live half filled. Fill them in, run `node scripts/build-legal.mjs`, and it passes.
  it('have no placeholder left', () => {
    const left = PAGES.flatMap(p => read(`public/${p}.html`).match(/\[[A-Z_]+\]/g) ?? [])
    expect([...new Set(left)]).toEqual([])
  })

  it('are what legal/ makes, so nobody edits only the result', () => {
    const built = buildLegalPages()
    for (const p of PAGES) expect(read(`public/${p}.html`)).toBe(built[p])
  })

  it.each(PAGES)('%s says what it is and runs no script', p => {
    const html = read(`public/${p}.html`)
    expect(html).toMatch(/^<!DOCTYPE html>\n<html lang="en">/)
    expect(html.match(/<title>.+ — Rankworld<\/title>/g)).toHaveLength(1)
    expect(html.match(/<meta name="description" content="[^"]{50,160}">/g)).toHaveLength(1)
    expect(html).toContain(`<link rel="canonical" href="https://rankworld.net/${p}">`)
    expect(html).toContain('<meta name="viewport" content="width=device-width, initial-scale=1">')
    expect(html).toContain('<meta name="color-scheme" content="light dark">')
    expect(html).toContain('prefers-color-scheme: dark')
    expect(html).toContain('https://rankworld.net/og.png')
    expect(html.match(/<h1/g)).toHaveLength(1)
    expect(html).not.toMatch(/<script|<iframe|<img|\son\w+=|javascript:/i)
    expect(html).toContain('touch-action: manipulation')
    // In the page itself: today's build leaves the site's policy off files it reaches by a rewrite.
    expect(html).toContain(`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src 'self';`)
  })

  it('open without .html, on today’s build', async () => {
    const rewrites = await nextConfig.rewrites!() as { beforeFiles: { source: string; destination: string }[] }
    expect(rewrites.beforeFiles).toEqual(PAGES.map(p => ({ source: `/${p}`, destination: `/${p}.html` })))
  })

  it('are linked from the footer, the sitemap and each other', () => {
    for (const p of PAGES) {
      expect(read('app/page.tsx')).toContain(`href="/${p}"`)
      expect(read('app/sitemap.xml/route.ts')).toContain(`\${SITE_URL}/${p}`)
      for (const other of PAGES) expect(read(`public/${p}.html`)).toContain(`href="/${other}"`)
    }
  })
})

// The privacy page makes promises about the code. If one of these fails, change the page as well.
describe('what the privacy page says is what the code does', () => {
  const privacy = words(read('public/privacy.html'))
  it('cookies and how long they last', () => {
    const days = (Date.parse(/Expires=([^;]+)/.exec(sessionCookie('x'))![1]) - Date.now()) / 86_400_000
    expect(Math.round(days)).toBe(90)
    expect(privacy).toContain('rw_session holds the random visitor id. It lasts 90 days')
    expect(VERIFIED_TTL_SECONDS).toBe(24 * 3600)
    expect(privacy).toMatch(/rw_verified .* It lasts 24 hours/)
  })
  it('the smallest group behind a crowd total', () => {
    expect(privacy).toContain(`at least ${MIN_SAMPLE} people`)
  })
  it('how long backups are kept', () => {
    expect(read('workers/backup/index.ts')).toContain('RETENTION_DAYS = 30')
    expect(privacy).toContain('Backups are normally kept for 30 days')
  })
  it('no analytics or advertising in the site', () => {
    for (const f of ['app/layout.tsx', 'app/page.tsx', 'app/b/[token]/page.tsx', 'app/browse/page.tsx', 'app/create/page.tsx']) {
      expect(read(f)).not.toMatch(/analytics|gtag|cloudflareinsights|plausible|posthog/i)
    }
    expect(privacy).toContain('no analytics')
  })
  it('how many reports hide a bracket is not promised, only that enough do', () => {
    expect(read('app/api/brackets/[id]/report/route.ts')).toContain('SET is_public = 0')
    expect(words(read('public/terms.html'))).toContain('gets enough reports is hidden from Browse automatically')
  })
})
