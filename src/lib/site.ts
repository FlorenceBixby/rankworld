// Canonical origin for sitemap/canonical/JSON-LD. Prod domain not announced yet (human gate), so
// default to rankworld.net per robots.txt; override with NEXT_PUBLIC_SITE_URL.
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://rankworld.net').replace(/\/$/, '')
