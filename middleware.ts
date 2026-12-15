import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

const PREVIEW_HOSTS = ['preview.rankworld.pages.dev', 'rankworld.pages.dev']

export function middleware(request: NextRequest) {
  const host = request.headers.get('host') ?? ''
  const isPreview = PREVIEW_HOSTS.some(h => host === h || host.endsWith(`.rankworld.pages.dev`))

  const response = NextResponse.next()
  if (isPreview) {
    response.headers.set('X-Robots-Tag', 'noindex, nofollow')
  }
  return response
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
}
