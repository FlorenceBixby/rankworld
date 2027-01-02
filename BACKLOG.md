# Rankworld Backlog

**Last updated: 2026-12-16**
Ranked by impact/effort. Head of Product re-ranks weekly.

Impact: H=high M=medium L=low | Effort: H=hard M=medium L=light | Status: 🔴 blocked 🟡 in progress ✅ done

---

## P0 — Sprint 1 (this week)

| # | Item | Impact | Effort | Owner | Status | Notes |
|---|------|--------|--------|-------|--------|-------|
| 1 | SSR: convert homepage to server component | H | M | Frontend | 🟡 | Unlocks all SEO; `'use client'` is the blocker |
| 2 | SSR: convert browse page to server component | H | M | Frontend | — | Depends on #1 pattern |
| 3 | SSR: convert bracket page to server component | H | H | Frontend | — | Most complex; bracket data needs server fetch |
| 4 | Add `<title>` + `<meta description>` per page | H | L | Frontend | — | Depends on #1-3 |
| 5 | Featured bracket: Best Sports Movies (16) | H | M | Content | ✅ | Live |
| 6 | Featured brackets: 5 more (Sports, Movies, TV, Music, Food) | H | M | Content | ✅ | 6 live. 4 more (Games, Books, TV, Food) in PR #45 and on preview; production needs migration 0005 applied |
| 7 | Slug-based URLs for brackets (/b/best-sports-movies-of-all-time) | H | M | Backend | — | Done 2026-12-25 in PR #45: /b/title-slug-token, no column needed; old links still work |
| 8 | Stats aggregation: champion_count + vote_counts in D1 | H | M | Backend | ✅ | Done 2026-12-27: counted from `votes` when asked for, no new tables |

---

## P1 — Sprint 2

| # | Item | Impact | Effort | Owner | Status | Notes |
|---|------|--------|--------|-------|--------|-------|
| 9 | Genre hub page (browse by genre, trending, newest) | H | M | Frontend | 🟡 | Category filters on /browse done 2026-12-21; trending and separate genre pages still open |
| 10 | Crowd stats display on bracket page | H | M | Frontend | ✅ | Done 2026-12-27: champion % and head-to-head on finished featured brackets, from 10 people up; upsets vs seed still open |
| 11 | Champion moment animation | M | M | Frontend | — | Delight; peak-end rule |
| 12 | Hover/press/focus states on matchup cards | M | L | Frontend | ✅ | Hover and press done 2026-12-26 in PR #45; focus ring was already global |
| 13 | Share result card (your champion + % who agree) | H | M | Frontend | 🟡 | Text share of your champion done; image and % who agree still open |
| 14 | OG image per bracket (static template) | M | M | Backend | 🟡 | Shared card (public/og.png) on every page 2026-12-25; per-bracket picture from its own Worker, `workers/og`, 2026-12-30; champion still open. |
| 15 | Native share button (mobile) | M | L | Frontend | ✅ | Low effort, high mobile impact |
| 16 | Create flow: progress indicator | M | L | Frontend | ✅ | Already on the create page (StepIndicator) |
| 17 | Create flow: "back" from champion screen | M | L | Frontend | ✅ | Champion panel: share result, more brackets, make your own |

---

## P2 — Sprint 3+

| # | Item | Impact | Effort | Owner | Status | Notes |
|---|------|--------|--------|-------|--------|-------|
| 18 | sitemap.xml auto-generated | M | M | Backend/SEO | ✅ | shipped loop 1 |
| 19 | robots.txt | L | L | SRE | ✅ | exists; points to rankworld.net |
| 20 | Schema.org structured data on bracket pages | M | M | Frontend | ✅ | ItemList JSON-LD |
| 21 | In-app feedback widget | M | M | Frontend | — | |
| 22 | Nightly D1 backup Worker + R2 | M | H | SRE | — | Needs R2 bucket (Burke creates) |
| 23 | Accessibility pass (axe to 0) | M | M | A11y | ✅ | Done 2026-12-29: axe 0 on home, browse, create and bracket pages, phone and desktop, in every step. Next.js's own 404 page has no main landmark; give the new site its own |
| 24 | Privacy & terms pages | M | L | Content | — | Required before public launch |
| 25 | CSP header | M | M | Security | ✅ | live |
| 26 | Security headers pass | M | L | Security | — | |
| 27 | axe scan in CI | M | L | QA | — | |
| 28 | Flow tests (Playwright or curl) | M | M | QA | 🟡 | 2026-12-29: API flows run in `npm test` (src/__tests__/flows.test.ts); browser flows by hand (`npx playwright test -c e2e`). 2027-01-01: browser flows run on every pull request (`browser-tests.yml`). 2027-01-02: required for a merge |
| 29 | BUGS.md | L | L | QA | — | Tracking file |
| 30 | AGENT_RULES.md: add destructive-change guard | M | L | SRE | — | Referenced but not fully defined |

---

## Parking Lot

| # | Item | Notes |
|---|------|-------|
| A | Account auth / saved brackets | Big decision; defer |
| B | "Create from template" with AI suggestions | Needs account auth first |
| C | Comments on brackets | Moderation burden; defer |
| D | Embeds / widgets | Defer post-launch |
| E | Monetization | Defer until 100 DAU |
| F | Tailwind v3→v4 upgrade | Not before 2026-12-29; own task with page-by-page visual check; v4 is a breaking major release |

---

## Completed ✅

| Item | Date | Outcome |
|------|------|---------|
| CI pipeline (check→preview→smoke→prod) | 2026-12-14 | Green |
| Turnstile on create + vote | 2026-12-14 | Live |
| Preview D1 isolation (rankworld-preview) | 2026-12-15 | Verified |
| Anonymous session auth | 2026-12-13 | Live |
| Moderation (blocked terms + report flow) | 2026-12-13 | Live |
| Vote deduplication (DB-enforced) | 2026-12-13 | Live |
| Team charters (14 roles) | 2026-12-15 | docs/team/ |
| SCORECARD.md baseline | 2026-12-15 | docs/ |
| ROADMAP.md + BACKLOG.md | 2026-12-15 | repo root |

## Loop 1 additions
- sitemap/canonical hardcode rankworld.net (domain not bought) — set NEXT_PUBLIC_SITE_URL once domain decided
- DONE 2026-12-25: sitemap lists slug addresses
- Persona walks via real browser/mobile not done this loop (curl-level only) — do next loop
- Lighthouse/axe baselines still TBD

## Loop 2 additions (2026-12-15)
- P0 (Burke): CI deploy-preview fails with Cloudflare auth error 10000; no push to main reaches prod until CLOUDFLARE_API_TOKEN works
- P1: CI deploy-preview builds with `pages:build` (real sitekey) and will overwrite preview with a build the persona walk can't pass Turnstile on; should use `pages:build:preview`
- P1: framer-motion still loads on /browse, /b/[token], /create; apply the homepage CSS treatment and check for SSR `opacity: 0` on each
- P2: persona walk leaves a "Best Pizza Toppings" bracket on preview every run; add preview-only cleanup
- P2: run real Lighthouse + axe baselines (neither is installed in the repo)

## Loop additions (2026-12-16, accessibility)
- P0: picks mutate the shared `brackets.data`, so the first person to play a bracket (including a featured one) fills it in for everyone. Store picks per session and replay them over the pristine bracket; blocks crowd stats and "you vs the crowd"
- DONE 2026-12-19: PUT /api/brackets/[id] rate limit (600/min/IP, 120/min/visitor)
- DONE 2026-12-20: finals slots mark only the real winner (`finalistMatch`); the P0 per-visitor picks item above is stale, it shipped 2026-12-17
- DONE 2026-12-19: focus moves to the next pickable slot after a keyboard pick (effect-based, browser-checked locally; see DIGEST)
- P2: add the axe scan and keyboard create+vote run to the repo as a test (supports #27, #28)
- P2: persona walk reports a persona as `ok: true` even when one of its steps failed



- 2026-12-17: DONE per-visitor picks on featured brackets (loop/2026-12-17-per-visitor-picks). Follow-up: crowd stats should read from `votes`, not bracket data.

## Deps additions (2026-12-17)
- Tailwind v3→v4 upgrade: **not before 2026-12-29**. Own task; requires page-by-page visual check. Add to Parking Lot or P2 sprint when sprint planning resumes after Dec 29.
- Dependabot alerts: all 20 dismissed as tolerable_risk/no-fix-available. Monitor Next.js and wrangler releases weekly; open a PR when either fixes a pinned dep (postcss inside next, undici). Flag Burke only if a new alert affects the live site.
- DONE 2026-12-19: shared IPs get 600/min and each visitor 120/min; the page shows a friendly "Slow down a sec" message on a 429

- DONE 2026-12-20: /browse no longer loads framer-motion (CSS entrance + hover, server-rendered). Remaining on framer-motion: /b/[token] (TeamSlot, Bracket, BracketView) and /create.
- DONE 2026-12-20: share button opens the device share sheet on touch screens; a blocked clipboard now shows a message
- 2026-12-21: each /browse?category= view shares /browse's canonical URL and title; give genres their own pages after the move off Next.js
- DONE 2026-12-25: /create no longer loads framer-motion (147→110 KB) and its first step shows before scripts run; only /b/[token] still uses it, after PR #46
- DONE 2026-12-24: the Add your items step no longer scrolls sideways on a phone; Review wraps very long words
- P2 2026-12-24: a bracket with a 40-letter single word in its title or items makes /b/[token] scroll sideways at 375px (783px over) and 768px (390px over); fix after PR #45 and #46
- DONE 2026-12-26: Create inputs are 16px and the item list is one column on a phone (in PR #45)
- P3 2026-12-26: on the item list, Enter does not move to the next box; a 64-item list is now a long single column on a phone
- P3 2026-12-26: src/components/Bracket.tsx, BracketColumn.tsx and TeamSlot.tsx are not used by any page; delete them after PR #46, which edits two of them
- 2026-12-21: /browse shows at most 20 brackets and its count stops at 20; add paging before there are more
- P2 2026-12-26: one test in src/__tests__/live-check.test.ts ("returns error when both CF and GH fail") failed once and passed on two reruns; the guard's tests need Burke to change
- P2 2026-12-26: the persona walk's leftover brackets push older ones off the first page of preview's /browse (20 max)
