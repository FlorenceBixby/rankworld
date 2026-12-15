# Baseline Audit — 2026-12-15

Audited against: `https://preview.rankworld.pages.dev`
Run by: QA Engineer / Accessibility Specialist / Security Engineer
Next audit: after Sprint 1 ships

---

## 1. Performance / SSR 🟡 Needs Work

**Key finding: Pages ARE server-rendered by Next.js — real HTML is in the initial response. However the homepage is `'use client'` and relies on `opacity:0` initial animation states, meaning the visible content exists in HTML but is invisible until JS hydrates.**

The `<div hidden="">` pattern in the body is normal Next.js RSC streaming — not a hollow shell.

```
curl -s https://preview.rankworld.pages.dev | grep -c "<button"
# Returns: 11 — real buttons present in HTML
```

Body text visible in raw HTML (before JS):
> "RANK WORLD Browse Create bracket Bracket tournaments for everything Rank anything. Settle everything. Create a bracket tournament for any list..."

**Issues:**
- Hero section uses `opacity:0; transform:translateY(12px)` as inline styles — content is present in HTML but invisible until Framer Motion JS runs. Googlebot may not wait.
- Browse page shows "Browse brackets — public" but no actual brackets (D1 is empty; fine now, but once brackets exist they should SSR-render)
- Performance score: **not measurable via curl** — requires Lighthouse CI run. Flagged for Sprint 1.

**Browse page title is wrong:** returns `"Rankworld — Rank anything. Settle everything."` — should be `"Browse Brackets | Rankworld"`. The browse page does not set its own metadata.

---

## 2. SEO 🔴 Critical

| Check | Homepage | Browse |
|-------|----------|--------|
| `<title>` | ✅ "Rankworld — Rank anything. Settle everything." | ❌ Same as homepage (not unique) |
| `<meta description>` | ✅ Present | ❌ Same as homepage (not unique) |
| `<h1>` | ✅ in JS; not inspectable by curl | ✅ "Browse brackets" |
| OG `og:title` | ❌ Missing | ❌ Missing |
| OG `og:description` | ❌ Missing | ❌ Missing |
| `og:image` | ❌ Missing | ❌ Missing |
| `<link rel="canonical">` | ❌ Missing | ❌ Missing |
| Unique per-page title | ❌ | ❌ |
| Unique per-page description | ❌ | ❌ |

**sitemap.xml:** `404` — not present.
**robots.txt:** Returns 200 but content is Cloudflare's AI-training boilerplate — no `User-agent` or `Sitemap` directive. Not a real robots.txt.

**Summary:** No OG tags, no canonical URLs, no sitemap, no unique per-page metadata. This is the top Sprint 1 priority alongside SSR hydration concerns.

---

## 3. Security Headers 🔴 Critical

```
curl -sI https://preview.rankworld.pages.dev
```

**Present:** `content-type`, Cloudflare `cf-ray`, `report-to` / `nel` (CF network error logging), `alt-svc`

**Missing (all of them):**
- ❌ `Content-Security-Policy` — XSS protection; highest priority
- ❌ `X-Frame-Options` — clickjacking protection
- ❌ `X-Content-Type-Options` — MIME sniffing protection
- ❌ `Referrer-Policy` — referrer leakage control
- ❌ `Permissions-Policy` — feature policy
- ❌ `Strict-Transport-Security` — HSTS (Cloudflare may add this at the edge, but not present in response)
- ❌ `Cross-Origin-Opener-Policy`
- ❌ `Cross-Origin-Embedder-Policy`

**Expected grade on securityheaders.com: F**

Fix: Add a `_headers` file to the Pages build output or set headers in `next.config.js` / middleware.

---

## 4. Accessibility 🟡 Needs Work

**Buttons:** All 11 buttons have visible text labels ✅
**Links:** All 6 links have text content ✅
**Images:** None present (no `<img>` tags) ✅
**Form inputs:** None on homepage ✅
**`<main>` landmark:** Present ✅
**`<nav>` landmark:** Present ✅

**Issues:**
- ❌ No skip-to-content link — keyboard users must tab through nav on every page
- ❌ `<nav>` has no `aria-label` — screen readers can't distinguish it from other nav regions
- ❌ Hero section buttons in the demo bracket have no context — "Illmatic" vs "To Pimp a Butterfly" buttons don't announce they are vote choices
- ❌ `<button>` inside `<a>` on "Create bracket" nav link — invalid HTML (interactive element inside interactive element)
- ⚠️ Color: `var(--text2)` (zinc-500 ≈ #71717a) on `var(--bg)` (#fafafa) — ratio ~4.5:1, borderline AA for body text
- ⚠️ Reduced motion: Framer Motion animations do not currently respect `prefers-reduced-motion` (needs code check)

**axe critical violations (estimated): 1–2** (button-in-link, nav aria-label)
**Keyboard completeness:** Not tested (requires browser); flagged for QA Sprint 1.

---

## 5. API Health 🟢 Good

```bash
curl -s https://preview.rankworld.pages.dev/api/brackets
# → {"brackets":[],"page":0}  HTTP 200
```

- `/api/brackets` returns 200 with correct shape ✅
- `brackets: []` — expected (D1 preview is empty) ✅
- Response time: fast (Cloudflare edge) ✅

---

## Summary Table

| Area | Rating | Top Fix |
|------|--------|---------|
| Performance/SSR | 🟡 | Add Lighthouse CI; fix `opacity:0` initial state |
| SEO | 🔴 | OG tags, canonical URLs, unique titles/descriptions, sitemap, real robots.txt |
| Security Headers | 🔴 | Add `_headers` file or middleware with CSP + all standard headers |
| Accessibility | 🟡 | Skip link, nav aria-label, fix button-in-link, test keyboard flows |
| API Health | 🟢 | No action needed |

---

## Sprint 1 Blockers from This Audit

1. **SEO metadata** — no OG tags, no canonical, no sitemap, same title/description everywhere
2. **Security headers** — zero security headers; trivially fixable with `_headers` or middleware
3. **robots.txt** — replace Cloudflare's AI-training boilerplate with a real file
4. **`<button>` inside `<a>`** — invalid HTML, accessibility violation
5. **Browse page metadata** — unique title/description needed per page
