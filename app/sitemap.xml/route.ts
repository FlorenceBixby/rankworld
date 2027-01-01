import { getRequestContext } from '@cloudflare/next-on-pages'
import type { Env } from '@/lib/types'
import { SITE_URL } from '@/lib/site'
import { bracketPath } from '@/lib/slug'

export const runtime = 'edge'

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

export async function GET() {
  const urls: { loc: string; lastmod?: string }[] = [
    { loc: `${SITE_URL}/` },
    { loc: `${SITE_URL}/browse` },
    { loc: `${SITE_URL}/privacy` },
    { loc: `${SITE_URL}/terms` },
  ]
  try {
    const env = getRequestContext().env as unknown as Env
    const { results } = await env.DB.prepare(
      'SELECT title, share_token, updated_at FROM brackets WHERE is_public = 1 ORDER BY created_at DESC LIMIT 5000'
    ).all()
    for (const r of (results ?? []) as { title: string; share_token: string; updated_at: number }[]) {
      const ms = r.updated_at < 1e12 ? r.updated_at * 1000 : r.updated_at
      urls.push({ loc: `${SITE_URL}${bracketPath(r.title, r.share_token)}`, lastmod: new Date(ms).toISOString() })
    }
  } catch {
    // fall through with static URLs only
  }
  const body =
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    urls.map(u => `  <url><loc>${esc(u.loc)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ''}</url>`).join('\n') +
    `\n</urlset>\n`
  return new Response(body, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' },
  })
}
