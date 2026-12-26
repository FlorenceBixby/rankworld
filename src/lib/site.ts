// Canonical origin for sitemap/canonical/JSON-LD. Prod domain not announced yet (human gate), so
// default to rankworld.net per robots.txt; override with NEXT_PUBLIC_SITE_URL.
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://rankworld.net').replace(/\/$/, '')

// The picture shown when a Rankworld link is shared. One card for every page.
export const OG_IMAGE = {
  url: '/og.png',
  width: 1200,
  height: 630,
  alt: 'Rankworld: rank anything, settle everything',
}
