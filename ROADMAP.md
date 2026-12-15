# Rankworld Roadmap

**Last updated: 2026-12-15**
Head of Product owns this. Re-ranked weekly with data.

---

## North Star
The most intuitive, fun, shareable ranking site on the internet. Anyone can rank anything bracket-style, see how their picks compare to the crowd, and share results worth arguing about.

---

## Now (Sprint 1 — Dec 15–21)

### 1. SSR / SEO foundation ⚠️ CRITICAL
**Why first:** Everything is `'use client'`; Google sees blank pages. Zero SEO value until fixed.
- Convert homepage, browse, and bracket pages to server components
- Server-render bracket data, metadata, titles per page
- Add `<title>`, `<meta description>`, canonical URLs
- Fix: `export const runtime = 'edge'` conflicts with client components

### 2. Featured bracket: "Best Sports Movies of All Time" (16-item)
**Why:** Site has no content; strangers bounce immediately. First featured bracket anchors the browse page and gives SEO something to index.
- Research field (critic + audience rankings)
- Seed properly (best vs best in R1 is bad seeding)
- One-line descriptions, clean slug
- Inserted into D1 prod + preview

### 3. 5 more featured brackets (Sports, Movies, TV, Music, Food)
**Why:** 1 bracket isn't a site. Need enough to feel worth exploring.

### 4. Stats infrastructure
**Why:** "You vs the crowd" is the core differentiator. Need running totals.
- champion_count, vote_count per item stored in D1
- API returns crowd stats per bracket
- Display on bracket page

---

## Next (Sprint 2 — Dec 22–28)

### 5. Genre hubs page
- Browse by genre, most played, newest, trending
- Server-rendered, indexed

### 6. Delight: micro-interactions
- Hover/press/focus states on matchup cards
- Satisfying round-advance animation (Framer Motion)
- Champion celebration moment

### 7. Share loop v1
- Result card: your champion + "X% agree"
- One-tap share (native share sheet on mobile)
- OG image per bracket result

### 8. Create flow improvements
- Progress indicator
- Template suggestions (pre-populated with popular items for chosen genre)
- "Add another" vs "Done" clearer

---

## Later (Sprint 3+)

### 9. Dynamic OG images per bracket
- Cloudflare Worker image generation (Satori or @cloudflare/workers-og)
- Displays bracket title, top 4 seeds, Rankworld branding

### 10. sitemap.xml + robots.txt + structured data
- Auto-generated sitemap from D1 bracket list
- Schema.org Event/FAQ markup on stats pages

### 11. In-app feedback widget
- Simple "👍 / 👎 + optional comment" on bracket page
- Stored in D1; surfaced in digest

### 12. Nightly D1 backup Worker
- Export to Cloudflare R2 (private bucket)
- Restore drill per RESTORE.md

### 13. Accessibility pass
- axe scan to 0 critical/serious
- Keyboard-complete all flows
- Screen reader testing

### 14. Privacy & terms pages
- What we collect, how long we keep it
- 13+ age requirement
- Cookie disclosure

---

## Parking Lot (review monthly)
- Accounts / saved brackets (needs auth decision)
- Comments / reactions on brackets
- "Create from template" with AI suggestions
- Embeds / widgets for other sites
- Mobile app
- Monetization (once traffic justifies it)

---

## Graduated
- CI pipeline: check → preview → smoke → prod ✅
- Turnstile on create + vote ✅
- Preview D1 isolation ✅
- Anonymous session auth ✅
- Moderation (blocked terms + report flow) ✅
- Vote deduplication ✅
