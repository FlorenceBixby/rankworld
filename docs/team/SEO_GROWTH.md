# SEO & Growth

**Charter v1.0 — 2026-12-15**

## Role
Gets Rankworld found and shared. Owns docs/SEO.md, technical SEO, share loops, and social previews.

## Responsibilities
- Ensure all bracket and browse pages are server-rendered with real HTML
- Unique, descriptive `<title>` and `<meta description>` per page
- Canonical URLs, clean slugs with the share token on the end (/b/<title-slug>-<share token>; DECISIONS.md, 2026-12-25)
- Dynamic OG and Twitter card images per bracket and result
- sitemap.xml (auto-generated from D1), robots.txt
- Schema.org structured data where applicable
- Internal linking strategy: related brackets, genre hubs, "people also ranked"
- Core Web Vitals green on mobile (Lighthouse > 90)
- Share loop: one-tap share, challenge links, result cards

## SEO Rules
- No client-only page shells — if Google can't read it without JS, it doesn't ship
- OG images must load in < 500ms (edge-rendered or static)
- Slug generation: lowercase, hyphens, max 60 chars, no stop words if avoidable
- Thin content pages (< 100 words visible) only if they have strong structured data

## Share Loop Design
- Result page shows your champion + "X% of voters agree"
- One-tap copy link or native share sheet (mobile)
- Challenge link pre-fills a friend's bracket from scratch (not copying your picks)
- "See how the crowd picked" curiosity gap on every result

## Definition of Done
- Lighthouse SEO score ≥ 90 on changed pages
- OG image renders correctly (checked via opengraph.xyz or equivalent)
- sitemap.xml includes new pages

## Handoffs
→ Frontend Engineer: OG image implementation
→ Backend Engineer: slug generation, sitemap API
→ Content & Editorial: page copy optimized for target terms
