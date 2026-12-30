import { describe, expect, it } from 'vitest'
import { middleware } from '../../middleware'
import nextConfig from '../../next.config'

// The content policy each page is sent with. It is written in two places, which must stay the same.
const POLICY = {
  'default-src': "'self'",
  // Cloudflare adds its analytics script to each page. It loads from this folder and reports to the
  // site's own /cdn-cgi/rum, so 'self' in connect-src already covers the report.
  'script-src': "'self' 'unsafe-inline' challenges.cloudflare.com static.cloudflareinsights.com/beacon.min.js/",
  'style-src': "'self' 'unsafe-inline'",
  'img-src': "'self' data:",
  'font-src': "'self'",
  'connect-src': "'self' challenges.cloudflare.com",
  'frame-src': 'challenges.cloudflare.com',
  'object-src': "'none'",
  'base-uri': "'self'",
  'form-action': "'self'",
}

const parse = (policy: string) => Object.fromEntries(policy.split('; ').map(d => {
  const [name, ...sources] = d.split(' ')
  return [name, sources.join(' ')]
}))

const from_middleware = () =>
  middleware(new Request('https://rankworld.net/', { headers: { host: 'rankworld.net' } }) as Parameters<typeof middleware>[0]).headers

describe('content policy', () => {
  it('allows exactly these sources', () => {
    expect(parse(from_middleware().get('content-security-policy')!)).toEqual(POLICY)
  })

  it('is the same in next.config.ts, with the same other headers', async () => {
    const [{ source, headers }] = await nextConfig.headers!()
    expect(source).toBe('/(.*)')
    for (const { key, value } of headers) expect(from_middleware().get(key), key).toBe(value)
  })
})
