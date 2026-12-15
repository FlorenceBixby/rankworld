# Rankworld Scorecard

Scores tracked over time. Scores can fall. Last updated: 2026-12-15 (baseline).

---

## UX

| Metric | Baseline | Target | Current |
|--------|----------|--------|---------|
| Creator: time to create (min) | unmeasured | < 2 min | — |
| Creator: steps to first pick | unmeasured | ≤ 3 | — |
| Voter: time to complete bracket | unmeasured | < 5 min | — |
| Voter: completion rate | unmeasured | > 70% | — |
| Explorer: pages/session | unmeasured | > 2 | — |
| Dead ends (heuristic) | 3 found* | 0 | 3 |
| Heuristic violations (Nielsen) | unmeasured | < 5 | — |

*Dead ends: (1) no empty state on browse page, (2) no way back from champion screen, (3) create page has no progress indicator

---

## Performance (mobile, Lighthouse)

| Metric | Baseline | Target | Current |
|--------|----------|--------|---------|
| Performance score | TBD* | ≥ 85 | — |
| LCP (s) | TBD | < 2.5 | — |
| CLS | TBD | < 0.1 | — |
| INP (ms) | TBD | < 200 | — |
| JS bundle (KB gzip) | TBD | ≤ 150 | — |

*Baseline Lighthouse run pending (loop 1)

---

## SEO

| Metric | Baseline | Target | Current |
|--------|----------|--------|---------|
| Lighthouse SEO score | TBD | ≥ 90 | — |
| Pages server-rendered | 0 of 4 | 4 of 4 | 3 of 4 (create is client) |
| sitemap.xml | absent | present, valid | present (dynamic, /sitemap.xml) |
| Structured data | absent | present on bracket pages | present (ItemList JSON-LD) |
| OG images | absent | present per bracket | absent |

---

## Accessibility

| Metric | Baseline | Target | Current |
|--------|----------|--------|---------|
| axe critical violations | TBD | 0 | — |
| axe serious violations | TBD | 0 | — |
| Keyboard-complete: create flow | unknown | yes | unknown |
| Keyboard-complete: vote flow | unknown | yes | unknown |
| Lighthouse a11y score | TBD | ≥ 90 | — |

---

## Security

| Metric | Baseline | Target | Current |
|--------|----------|--------|---------|
| npm audit high/critical | 10* | 0 | 10 |
| Security headers score | TBD | A+ | — |
| CSP present | no | yes | yes |
| Turnstile on create | yes | yes | yes |
| Turnstile on vote | yes | yes | yes |

*10 remaining vulns: sharp, ws, zod — no upstream fix available

---

## Quality

| Metric | Baseline | Target | Current |
|--------|----------|--------|---------|
| Unit tests | 12 | > 20 | 18 |
| Flow tests | 0 | > 5 | 0 |
| CI green | yes | always | yes |
| Bugs open P0/P1 | 0 | 0 | 0 |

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
| Featured brackets live | 0 | 10 | 6 |

---

## Score History

| Date | Loop | Key Change | Performance | SEO | A11y | Security | Quality |
|------|------|-----------|-------------|-----|------|----------|---------|
| 2026-12-15 | Baseline | Charter + docs | TBD | 0/5 | TBD | 2/5 | 3/5 |
| 2026-12-15 | Loop 1 (SEO) | sitemap.xml, JSON-LD, canonical | TBD | 2.5/5 | TBD | 3/5 | 3/5 |
