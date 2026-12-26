# Rankworld Scorecard

Scores tracked over time. Scores can fall. Last updated: 2026-12-26.

---

## UX

| Metric | Baseline | Target | Current |
|--------|----------|--------|---------|
| Creator: time to create (min) | unmeasured | < 2 min | — |
| Creator: steps to first pick | unmeasured | ≤ 3 | — |
| Voter: time to complete bracket | unmeasured | < 5 min | — |
| Voter: completion rate | unmeasured | > 70% | — |
| Explorer: pages/session | unmeasured | > 2 | — |
| Dead ends (heuristic) | 3 found* | 0 | 0 once PR #45 ships |
| Heuristic violations (Nielsen) | unmeasured | < 5 | — |

*Dead ends: (1) no empty state on browse page, (2) no way back from champion screen, (3) create page has no progress indicator

---

## Performance (mobile, Lighthouse)

| Metric | Baseline | Target | Current |
|--------|----------|--------|---------|
| Performance score | TBD* | ≥ 85 | — |
| LCP (s) | 1.25 (homepage, preview, throttled Chromium 375px)† | < 2.5 | 0.55 (homepage, preview) |
| CLS | 0 (homepage)† | < 0.1 | 0 (homepage) |
| INP (ms) | TBD | < 200 | — |
| JS bundle (KB gzip) | 142 (homepage)† | ≤ 150 | 106 (homepage); /create 147 live, 110 in PR #45 (build output) |

*Lighthouse itself not run yet (not installed locally); score still TBD.

†Playwright + CDP, 4x CPU, 150ms RTT, ~1.6 Mbps down, median of 5 cold loads. Not comparable to Lighthouse numbers.

---

## SEO

| Metric | Baseline | Target | Current |
|--------|----------|--------|---------|
| Lighthouse SEO score | TBD | ≥ 90 | — |
| Pages server-rendered | 0 of 4 | 4 of 4 | 3 of 4 (create is client) |
| sitemap.xml | absent | present, valid | present (dynamic, /sitemap.xml) |
| Readable (slug) bracket addresses | no | yes | no live; yes in PR #45 |
| Structured data | absent | present on bracket pages | present (ItemList JSON-LD) |
| OG images | absent | present per bracket | absent live; one shared card in PR #45, not per bracket |

---

## Accessibility

| Metric | Baseline | Target | Current |
|--------|----------|--------|---------|
| axe critical violations | TBD | 0 | 0 (preview) |
| axe serious violations | 2 rules, failing on all 6 page states | 0 | 0 (preview; first screens at 375/768/1280px, 2026-12-24) |
| Keyboard-complete: create flow | unknown | yes | yes (preview, 8-team) |
| Keyboard-complete: vote flow | no (slots were click-only divs) | yes | yes (preview, 8-team) |
| Lighthouse a11y score | TBD | ≥ 90 | — |

---

## Security

| Metric | Baseline | Target | Current |
|--------|----------|--------|---------|
| npm audit high/critical | 10* | 0 | 6 (no fix applied) |
| Security headers score | TBD | A+ | — |
| CSP present | no | yes | yes |
| Turnstile on create | yes | yes | yes |
| Turnstile on vote | yes | yes | yes |

*10 remaining vulns: sharp, ws, zod — no upstream fix available

---

## Quality

| Metric | Baseline | Target | Current |
|--------|----------|--------|---------|
| Unit tests | 12 | > 20 | 238 |
| Flow tests | 0 | > 5 | 0 |
| CI green | yes | always | yes |
| Bugs open P0/P1 | 0 | 0 | 0 known |

---

## Cost (daily)

| Service | Baseline | Cap | Current |
|---------|----------|-----|---------|
| Cloudflare Pages | $0.00 | $1/day | $0.00 |
| D1 | $0.00 | $0.50/day | $0.00 |
| Workers | $0.00 | $0.50/day | $0.00 |
| Total | $0.00 | $2.00/day | $0.00 |

---

## Engagement (once traffic exists)

| Metric | Baseline | Target | Current |
|--------|----------|--------|---------|
| Bracket completion rate | — | > 60% | — |
| Share rate | — | > 20% | — |
| Return visits (7-day) | — | > 15% | — |
| Featured brackets live | 0 | 10 | 6 (4 more ready in migration 0005) |

---

## Score History

| Date | Loop | Key Change | Performance | SEO | A11y | Security | Quality |
|------|------|-----------|-------------|-----|------|----------|---------|
| 2026-12-15 | Baseline | Charter + docs | TBD | 0/5 | TBD | 2/5 | 3/5 |
| 2026-12-15 | Loop 1 (SEO) | sitemap.xml, JSON-LD, canonical | TBD | 2.5/5 | TBD | 3/5 | 3/5 |
| 2026-12-15 | Loop 2 (Performance) | Homepage off framer-motion: LCP 1.25s→0.55s, JS 142→106KB (preview) | 3.5/5 (homepage only) | 2.5/5 | TBD | 3/5 | 2/5 (CI red) |
| 2026-12-16 | Loop 1 (Accessibility) | axe → 0, keyboard voting, found and fixed voting being 100% broken (preview) | 3.5/5 (homepage only) | 2.5/5 | 4/5 (preview) | 3.5/5 | 2/5 (CI red, shared-state bug) |
