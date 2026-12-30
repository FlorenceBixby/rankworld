import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

// Hosts that should 301 → rankworld.net (keeps path)
const REDIRECT_TO_APEX = ['rankworld.pages.dev']
// Hosts that get noindex but serve content (preview deployments)
const PREVIEW_HOSTS = ['preview.rankworld.pages.dev']

const SECURITY_HEADERS: [string, string][] = [
  ['X-Frame-Options', 'DENY'],
  ['X-Content-Type-Options', 'nosniff'],
  ['Referrer-Policy', 'strict-origin-when-cross-origin'],
  ['Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()'],
  ['X-XSS-Protection', '0'],
  ['Cross-Origin-Opener-Policy', 'same-origin'],
  ['Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload'],
  [
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' challenges.cloudflare.com static.cloudflareinsights.com/beacon.min.js/",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data:",
      "font-src 'self'",
      "connect-src 'self' challenges.cloudflare.com",
      "frame-src challenges.cloudflare.com",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join('; '),
  ],
]

export function middleware(request: NextRequest) {
  const host = request.headers.get('host') ?? ''

  // 301: rankworld.pages.dev → rankworld.net
  if (REDIRECT_TO_APEX.includes(host)) {
    const url = request.nextUrl.clone()
    url.host = 'rankworld.net'
    url.port = ''
    return NextResponse.redirect(url, { status: 301 })
  }

  // 301: www.rankworld.net → apex (belt-and-suspenders; _redirects handles CDN level)
  if (host === 'www.rankworld.net') {
    const url = request.nextUrl.clone()
    url.host = 'rankworld.net'
    url.port = ''
    return NextResponse.redirect(url, { status: 301 })
  }

  const isPreview = PREVIEW_HOSTS.some(h => host === h || host.endsWith('.rankworld.pages.dev'))

  const response = NextResponse.next()

  for (const [key, value] of SECURITY_HEADERS) {
    response.headers.set(key, value)
  }
  if (isPreview) {
    response.headers.set('X-Robots-Tag', 'noindex, nofollow')
  }

  return response
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
}
