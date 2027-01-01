import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { VERIFIED_TTL_SECONDS } from '@/lib/verify'
import { sessionCookie } from '@/lib/session'
import { MIN_SAMPLE } from '@/lib/crowd'
import nextConfig from '../../next.config'
import { buildLegalPages, wrongValues } from '../../scripts/build-legal.mjs'

const root = path.join(__dirname, '../..')
const read = (file: string) => readFileSync(path.join(root, file), 'utf8')
const PAGES = ['privacy', 'terms'] as const
const words = (html: string) => html.replace(/<style>[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ')

describe('privacy and terms pages', () => {
  it('have no value missing or made up in legal/values.json, and nothing left to fill in', () => {
    expect(wrongValues(JSON.parse(read('legal/values.json')))).toEqual([])
    for (const p of PAGES) expect(words(read(`public/${p}.html`))).not.toMatch(/[[\]{}]|\bTBD\b|\bundefined\b/i)
  })

  const good = { LAST_UPDATED: 'December 31, 2026', CONTACT_EMAIL: 'privacy@example.com', OPERATOR_NAME: 'Ann Lee', MINIMUM_AGE: '13', REPLY_DAYS: '30', GOVERNING_LAW: 'Texas' }
  it('take real values', () => { expect(wrongValues(good)).toEqual([]) })
  it.each(Object.keys(good).flatMap(name => ['', '  ', 'TBD', 'tbd', '[NAME]', '[last updated]', '{{X}}', '<b>', 'todo', '?', undefined, 13].map(bad => [name, bad] as const)))(
    'refuse %s: %j', (name, bad) => { expect(wrongValues({ ...good, [name]: bad })).toEqual([name]) })
  it.each([
    ['CONTACT_EMAIL', 'privacy'], ['CONTACT_EMAIL', 'privacy@rankworld'], ['CONTACT_EMAIL', 'a b@example.com'], ['CONTACT_EMAIL', 'a@b.com, c@d.com'],
    ['LAST_UPDATED', 'soon'], ['LAST_UPDATED', 'December 2026'], ['LAST_UPDATED', 'February 30, 2026'], ['LAST_UPDATED', '12/31/2026'], ['LAST_UPDATED', '2026'],
    ['MINIMUM_AGE', 'thirteen'], ['MINIMUM_AGE', '0'], ['MINIMUM_AGE', '13+'], ['REPLY_DAYS', 'a few'], ['REPLY_DAYS', '-1'], ['REPLY_DAYS', '3.5'],
    ['OPERATOR_NAME', '123'], ['GOVERNING_LAW', '...'],
  ])('refuse %s: %s', (name, bad) => { expect(wrongValues({ ...good, [name]: bad })).toEqual([name]) })
  it('refuse a value that is missing or that no page knows', () => {
    const { GOVERNING_LAW: _, ...rest } = good
    expect(wrongValues(rest)).toEqual(['GOVERNING_LAW'])
    expect(wrongValues({ ...good, EXTRA: 'x' })).toEqual(['EXTRA'])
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
    // Cloudflare adds its visit counter to these pages too, so that one script may run, as on the rest of the site.
    // In the page itself: today’s build leaves the site's policy off files it reaches by a rewrite.
    expect(html).toContain(`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src static.cloudflareinsights.com/beacon.min.js/; connect-src 'self'; style-src 'unsafe-inline'; img-src 'self'; base-uri 'none'; form-action 'none'">`)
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

  it.each(['app/b/[token]/page.tsx', 'app/browse/page.tsx', 'app/create/page.tsx'])('are linked from %s', file => {
    expect(read(file)).toContain('<LegalFooter />')
    for (const p of PAGES) expect(read('src/components/LegalFooter.tsx')).toContain(`href="/${p}" className="footer-link"`)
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
  it('the smallest group behind what people chose', () => {
    expect(privacy).toContain(`Who people chose shows only once at least ${MIN_SAMPLE} people are in the total.`)
  })
  it('how long backups are kept', () => {
    expect(read('workers/backup/index.ts')).toContain('RETENTION_DAYS = 30')
    expect(privacy).toContain('Backups are normally kept for 30 days')
  })
  it('visits are counted by Cloudflare only, and nothing else is let in', async () => {
    for (const f of ['app/layout.tsx', 'app/page.tsx', 'app/b/[token]/page.tsx', 'app/browse/page.tsx', 'app/create/page.tsx']) {
      expect(read(f)).not.toMatch(/analytics|gtag|cloudflareinsights|plausible|posthog/i)
    }
    const [{ headers }] = await nextConfig.headers!()
    const policy = headers.find(h => h.key === 'Content-Security-Policy')!.value
    expect(policy.match(/script-src ([^;]+)/)![1].split(' ').filter(x => !x.startsWith("'"))).toEqual(['challenges.cloudflare.com', 'static.cloudflareinsights.com/beacon.min.js/'])
    expect(privacy).toContain('We count visits with Cloudflare Web Analytics.')
    expect(privacy).toContain('It sets no cookies')
    expect(privacy).not.toMatch(/no analytics/i)
  })
  it('a request to remove a bracket is looked at and answered within the days given', () => {
    const { CONTACT_EMAIL, REPLY_DAYS } = JSON.parse(read('legal/values.json')) as Record<string, string>
    expect(privacy).toContain(`Email ${CONTACT_EMAIL} with the link to the bracket. We’ll review it, remove it if it’s yours or breaks the rules, and answer within ${REPLY_DAYS} days.`)
  })
  it('the internet address stays in memory until the server restarts', () => {
    expect(read('src/lib/ratelimit.ts')).toContain('const counts = new Map<string, Entry>()')
    expect(privacy).toContain('until the server restarts')
    expect(privacy).not.toContain('short time')
  })
  it('how many reports hide a bracket is not promised, only that enough do', () => {
    expect(read('app/api/brackets/[id]/report/route.ts')).toContain('SET is_public = 0')
    expect(words(read('public/terms.html'))).toContain('gets enough reports is hidden from Browse automatically')
  })
})
