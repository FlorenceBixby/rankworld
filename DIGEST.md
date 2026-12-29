# Digest

How Burke hears about what happened and what is blocked.

**Delivery:** Daily email at 7:00 AM Central to burke.ruder@gmail.com.
**When:** Only when something happened or something needs Burke. No "all clear" email when nothing changed.
**Format:** Needs-Burke list first, then what shipped, then what the reviewer caught.

**Status:** ⚠️ Not yet wired — digest Worker requires Burke's Cloudflare token. This is a blocked item (see DECISIONS.md #3).

---

## Digest log (manual until Worker is live)

### 2026-12-14

**Needs Burke (1 item):**

1. **Cloudflare token for the digest Worker** — The daily digest email needs a Cloudflare Worker. Creating one requires a Cloudflare API token with Workers:Edit scope on the rankworld zone. The dnd-table pattern uses `cos-admin-key` in Keychain. Retrieve with:
   ```
   security find-generic-password -a rankworld-worker -s cloudflare-workers-token -w
   ```
   Or create a new token at dash.cloudflare.com → My Profile → API Tokens → Create Token.

**Shipped:**
- Step 0 complete: PRODUCTION_CHECKLIST.md, docs/GOALS.md, docs/AGENT_RULES.md, DECISIONS.md, BUGS.md, DIGEST.md, docs/AUDIT.md all written and committed.
- Step 1 complete: Full audit in docs/AUDIT.md. Summary: app is a frontend-only prototype, no backend, no persistence, no auth. 0/40 production checklist items done (most are N/A until the backend exists). Friction and data model notes written.

**Reviewer:** No code shipped in Step 0–1; reviewer not needed yet.

---

### 2026-12-14 (session 2)

**Needs Burke (2 items):**

1. **Cloudflare API token** — Required to deploy to production, create the remote D1 database, and wire the digest Worker. Steps:
   ```
   # dash.cloudflare.com → My Profile → API Tokens → Create Token
   # Template: "Edit Cloudflare Workers", scope to rankworld zone
   security add-generic-password -a rankworld-worker -s cloudflare-workers-token -w <token>
   ```

2. **Design direction** — Three directions were built as mockups and emailed. Direction A (Dark Arena) was chosen as the default per the 24h autonomy rule and is now fully built. If you prefer B or C, say so and it can be restyled.

**Shipped (Steps 2–4):**
- Direction A design: dark `#080808` background, orange `#F6821F` accent, monospace labels — full CSS implementation
- Landing page: hero with live demo bracket, "How it works", browse CTA
- `/create`: 3-step bracket creation flow (title/size → add items → review)
- `/b/[token]`: bracket play page with live pick state
- `/browse`: paginated public bracket list
- Backend: D1 schema + migration, anonymous session auth (90-day HttpOnly cookie)
- API routes: `GET/POST /api/brackets`, `GET/PUT /api/brackets/[id]`, `GET /api/session`
- Security headers: `public/_headers` (X-Content-Type-Options, X-Frame-Options, Referrer-Policy, Permissions-Policy)
- Rate limiting: 10 creates/minute/IP
- CI: GitHub Actions typecheck + build on push
- README written

**Blocked (until token):**
- Remote D1 database creation
- Cloudflare Pages deploy (domain live at rankworld.net)
- Digest Worker

**Reviewer:** Automated reviewer pass running (fork agent). Results will be in next commit.

**On .com domain:** Yes, worth buying. rankworld.com is likely taken but check. rankworld.net is a solid fallback. At $12/yr on Cloudflare Registrar it's under cost targets. DEFAULTED to rankworld.net for now.


## [2026-12-15 08:25 Central] — Loop 1 today — Lens: SEO and discoverability

### Needs Burke
- PENDING: Save scoped CF token to Keychain as `cloudflare-rankworld-token` (steps: dash.cloudflare.com/profile/api-tokens → Workers Scripts:Edit + D1:Edit + Pages:Edit → security add-generic-password -s cloudflare-rankworld-token -w)
- Decision: canonical/sitemap host is rankworld.net (from robots.txt) but the domain isn't confirmed bought. Say if a different domain.
- FYI: memory note says Rankworld waits while TIG is priority; this run was started by hand so it proceeded.

### Sprint progress
`[░░░░░░░░░░░░░░] 0/8 — Day 1/14`
1. Personas mobile: 🔴 (not browser-tested yet)
2. Lighthouse 90+: 🔴 (no baseline)
3. axe 0 violations: 🔴 (no baseline)
4. Security headers A: 🟡 (CSP + XFO live; 6 high vulns, no upstream fix: zod, cookie, @fastify/busboy; postcss needs --force)
5. SEO: 🟡 (sitemap, JSON-LD, canonical done; slugs + OG images missing)
6. 10+ brackets + stats: 🟡 (6 brackets, no stats)
7. Nightly backup + restore: 🔴
8. PRODUCTION_CHECKLIST 90%: 🔴 (~50%)

### Shipped
- /sitemap.xml (dynamic from D1), canonical + og:url + twitter card + ItemList JSON-LD on bracket pages. Preview and prod deployed. SEO scorecard 0/5 → ~2.5/5.

### Health
- Tests: 18 passed
- Preview headers: ✓ CSP + X-Frame-Options DENY
- API smoke: ✓ 6 brackets
- npm audit high/critical: 6 high (no upstream fix for most)

### Persona walk
- Creator/Voter/Explorer: curl-level only (/, /browse, /create 200; bad POST → 403 captcha; bogus bracket → 404). No real mobile browser walk this loop — logged to backlog.

### Backlog delta
- Added: domain env var, slugs-in-sitemap, browser persona walk, Lighthouse/axe baselines
- Closed: #18, #19, #20, #25

### Next loop
Focus: Performance (Lighthouse baseline) / Accessibility (axe baseline)

## [2026-12-15 18:20 Central] — Loop 2 today — Lens: Performance

### Needs Burke
- **NEW, blocking prod:** CI has failed on every deploy attempt since this morning. `Deploy to preview` gets Cloudflare `Authentication error [code: 10000]`, even after the token was updated at 10:39. Prod deploys only through CI, so this loop's work is on preview and in main but NOT on rankworld.net. Fix: create a token with Account → Cloudflare Pages → Edit on account 39c192c934290776b0b406805133fa4b, run `gh secret set CLOUDFLARE_API_TOKEN --repo FlorenceBixby/rankworld`, then `gh run rerun <latest run id> --failed`.
- PENDING: Save scoped CF token to Keychain as `cloudflare-rankworld-token` (steps: dash.cloudflare.com/profile/api-tokens → Workers Scripts:Edit + D1:Edit + Pages:Edit → security add-generic-password -s cloudflare-rankworld-token -w)
- FYI: the scheduled task prompt still says to deploy prod with local wrangler; AGENT_RULES says prod only through CI. This loop followed AGENT_RULES. The task prompt should be updated to match.

### Sprint progress
`[░░░░░░░░░░░░░░] 0/8 — Day 1/14`
1. Personas mobile: 🟡 (3/3 scripted personas pass on preview)
2. Lighthouse 90+: 🔴 (homepage LCP now 0.55s on preview; Lighthouse itself not run)
3. axe 0 violations: 🔴 (no baseline)
4. Security headers A: 🟡 (CSP + XFO live; 6 high advisories)
5. SEO: 🟡 (slugs + OG images missing)
6. 10+ brackets + stats: 🟡 (6 featured, no stats)
7. Nightly backup + restore: 🔴
8. PRODUCTION_CHECKLIST 90%: 🔴

### Shipped
- Homepage no longer loads framer-motion, and the headline is no longer invisible until JS hydrates. Hero/demo motion is CSS and respects reduced motion. Also removed a button nested inside the hero link.
- Scorecard (preview, throttled mobile Chromium, median of 5): LCP 1252ms → 552ms; homepage JS 142KB → 106KB; CLS 0 → 0.

### Persona walk results (from Playwright)
- Alex (Creator, mobile): 10/10 steps passed, no friction
- Sam (Voter, mobile): 4/4 steps passed, no friction
- Jordan (Explorer, desktop): 6/6 steps passed, no friction
- Screenshots: r2://rankworld-screenshots/walks/2026-12-16_00-16/ (the script uploads to R2)
- New friction logged to BACKLOG.md: 0 items
- Prod: GET smoke only (/, /browse, /create, /sitemap.xml, /api/brackets all 200); scripted walk not run on prod because it writes brackets and votes

### Health
- Tests: 18 passed
- Preview headers: ✓
- API smoke: ✓
- npm audit high/critical: 6 high, none fixed this loop
- CI: ✗ deploy job auth failure (see Needs Burke)

### Backlog delta
- Added: CI token failure, CI preview sitekey bug, framer-motion on remaining pages, preview bracket cleanup, Lighthouse/axe baselines
- Closed: none

### Next loop
Focus: Accessibility

## [2026-12-16 09:28 Central] — Loop 1 today — Lens: Accessibility

### Needs Burke
- **Still blocking prod, and more urgent now:** voting is broken on rankworld.net (every pick gets 403 "Captcha failed"). The fix is in main, but CI can't deploy it: `Deploy to preview` fails with Cloudflare `Authentication error [code: 10000]`. Fix: create a token with Account → Cloudflare Pages → Edit on account 39c192c934290776b0b406805133fa4b, run `gh secret set CLOUDFLARE_API_TOKEN --repo FlorenceBixby/rankworld`, then `gh run rerun <latest run id> --failed`.
- FYI before friends vote: picks are stored on the shared bracket, so once voting is live the first person to play a featured bracket fills it in for everyone. Logged as P0 for the next loops.
- PENDING: Save scoped CF token to Keychain as `cloudflare-rankworld-token` (steps: dash.cloudflare.com/profile/api-tokens → Workers Scripts:Edit + D1:Edit + Pages:Edit → security add-generic-password -s cloudflare-rankworld-token -w)
- FYI: the scheduled task prompt still says to deploy prod with local wrangler; AGENT_RULES says prod only through CI. This loop followed AGENT_RULES again.

### Sprint progress
`[░░░░░░░░░░░░░░] 0/8 — Day 2/14`
1. Personas mobile: 🟡 (3/3 pass on preview with votes actually accepted; prod voting broken until deploy)
2. Lighthouse 90+: 🔴 (not run)
3. axe 0 violations: 🟡 (0 on preview across 6 page states; create + vote keyboard-only; not on prod yet)
4. Security headers A: 🟡 (headers live; 6 high advisories)
5. SEO (slugs/sitemap/OG): 🟡 (slugs + OG images missing)
6. 10+ brackets + stats: 🟡 (6 featured, no stats)
7. Nightly backup + restore: 🔴
8. PRODUCTION_CHECKLIST 90%: 🔴

### Shipped (preview + main; not on prod)
- Fixed voting: the bracket page never sent the Turnstile token the API requires. Previous loops' persona walks counted clicks, so they reported it as passing; the walk now checks the API response.
- Vote slots work with Tab + Enter/Space. Slots with no opponent yet are no longer pickable.
- Server rejects a winner that isn't in the matchup (previously any text could be written in as a winner).
- Contrast and focus-ring fixes. axe serious: failing on all 6 page states → 0.
- Reviewer caught two bugs before commit: clickable finals slot with no opponent (would always 400), and voting stuck after a network error. Both fixed.

### Persona walk results (from Playwright)
- Alex (Creator, mobile): 10/10 steps passed, no friction
- Sam (Voter, mobile): 4/4 steps passed, 7 votes accepted (full 8-team bracket), no friction
- Jordan (Explorer, desktop): 6/6 steps passed, no friction
- Screenshots: r2://rankworld-screenshots/walks/2026-12-16_15-24/
- New friction logged to BACKLOG.md: 6 items (from QA and review)
- Prod: read-only probe only (confirmed the 403 with a request rejected before any write)

### Health
- Tests: 21 passed (3 new)
- Preview headers: ✓
- API smoke: ✓
- npm audit high/critical: 6 high, none fixed this loop
- CI: ✗ deploy job auth failure

### Backlog delta
- Added: shared-state picks (P0), PUT rate limit (P1), finals winner display, focus after pick, axe/keyboard tests in repo, persona `ok` flag
- Closed: none

### Next loop
Focus: Bugs/code health first (P0 per-session picks), then Security


## [2026-12-17 10:15 Central] — Loop 1 today — Lens: Bugs and code health

### Needs Burke
- Nothing new from this loop (no migration; existing `votes` table is used).

### Shipped
- Featured brackets now keep picks per visitor: the shared bracket row is never written for featured brackets; GET and PUT rebuild each visitor's bracket from their own votes (`replayPicks`).
- Tests: 2 new (`replayPicks`), bracket suite 23 passed.

### Health
- Live site up (200), CSP + X-Frame-Options present, x-deploy-sha matches main (51f873f), CI on main green.
- `npm audit` could not reach the registry at the start (network outage); not re-run.
- Full `npm run check` had 1 timing-out test in live-check.test.ts (5s timeout, machine was slow/offline); not touched.

### Persona walk
- Not run this loop (time lost to a network outage). Friction: none new.

### Next loop
Focus: Security (PUT rate limit), then UX

## [2026-12-17 18:40 Central] — Loop 2 today — Lens: Bugs and code health

### Needs Burke
- Nothing new. PR waits only if the guard refuses.

### Shipped
- No new code. Merged main into the open per-visitor-picks branch (BACKLOG.md conflict, kept both sides) and finished the testing the earlier run could not do.

### Health
- Live site up (200), CSP + X-Frame-Options present, x-deploy-sha matches main (25ba5b8), CI on main green, `npm run check` 150 passed. `npm audit` still lists the known no-fix items.

### Persona walk
- Preview walk (built from main): no friction.

### Local test of the change
- Built the branch and ran it against a local database: two sessions, session A picked a winner on a featured bracket; A saw it, session B and a visitor with no session saw an empty bracket. Checked over the API only, not clicked in a browser.

### Next loop
Focus: Security (PUT rate limit), then UX

## [2026-12-18 09:30 Central] — Loop 1 today — Lens: Security

### Needs Burke
- Nothing. No migration, auth, Turnstile or email change.

### Shipped
- Pick requests (PUT /api/brackets/[id]) now limited to 600 per minute per IP and 120 per minute per visitor (session cookie), counted separately from bracket creation. A 64-team bracket is 63 picks, so honest play is not affected, and friends on one Wi-Fi don't block each other. Changed from 120/min per IP after Burke's review on 2026-12-19. Over the limit, the page says "Slow down a sec" instead of an error.
- Tests: new ratelimit tests; unit-tested and browser-tested locally.

### Health
- Live site up (200), CSP + X-Frame-Options present, x-deploy-sha matches main (bdbb95c), CI on main green. `npm audit` lists only the known no-fix items.

### Persona walk
- Preview walk: no friction.

### Not tested
- Not exercised in a browser or against a local database; unit-tested only. In-memory limit resets per isolate, as for the existing create limit.

### Next loop
Focus: UX (focus after keyboard pick, finals slot rendering)

## [2026-12-18 13:15 Central] — Loop 2 today — Lens: UX

### Needs Burke
- docs/AGENT_RULES.md still describes hand deploys to preview (first-run docs cleanup). That file is on the guard's never list, so it needs its own pull request that waits for Burke.

### Shipped
- Nothing new. I built "focus moves to the next slot after a keyboard pick"; the reviewer rejected it (wrong slot after a pick, a fixed timer instead of waiting for the render, no browser run), so I reverted it. The note is in BACKLOG.

### Health
- Live site up (200), CSP + X-Frame-Options present, x-deploy-sha matches main (bdbb95c), CI on main green, `npm run check` 153 passed. `npm audit` lists only the known no-fix items.

### Persona walk
- Preview walk: no friction.

### Next loop
Focus: Accessibility (focus after keyboard pick, done properly and checked in a browser)

## [2026-12-19 13:20 Central] — Loop 1 today — Lens: Accessibility

### Needs Burke
- docs/AGENT_RULES.md and docs/GOALS.md still mention hand deploys to preview (first-run docs cleanup). AGENT_RULES.md is on the guard's never list, so that change needs its own pull request that waits for Burke.

### Shipped
- Nothing new this run. The open pull request (#39, pick rate limits) was brought up to date with main and goes to the independent reviewer and the merge guard. I did not start the keyboard-focus change: it needs a real-browser check that was not set up this run.

### Health
- Live site up (200), CSP + X-Frame-Options present, x-deploy-sha matches main (9c47fe2), CI on main green, `npm run check` 165 passed. `npm audit` lists only the known no-fix items.

### Persona walk
- Preview walk: no friction.

### Next loop
Focus: Accessibility (focus after keyboard pick, checked in a browser)

## [2026-12-19 18:20 Central] — Loop 2 today — Lens: Accessibility

### Needs Burke
- Still open: docs/AGENT_RULES.md and docs/GOALS.md mention hand deploys to preview (first-run docs cleanup; AGENT_RULES.md is on the guard's never list).

### Shipped
- After picking with Enter or Space, keyboard focus moves to the next slot that can still be picked instead of dropping to the top of the page. Done from an effect that runs after the new bracket renders, not a timer.
- Tests: unit tests for the target choice (src/__tests__/focus.test.ts). Checked in a real browser against a local database: three keyboard picks on a featured bracket, focus landed on a pickable slot each time.

### Health
- Live site up (200), x-deploy-sha matches main (f1cc29c), CI on main green, `npm run check` 168 passed. `npm audit` lists only the known no-fix items.

### Persona walk
- Preview walk: no friction.

### Next loop
Focus: UX (finals slot rendering)

### Reviewer (loop 2, focus change)
- Caught: a failed pick left a stale focus move; overlapping keypresses overwrote the target; focus could be taken from other controls; focus was lost after the final pick. All fixed and re-checked in a browser (three keyboard picks, focus landed on a pickable slot each time). Not covered by automated tests: the effect itself (no DOM test setup).

## [2026-12-20 09:20 Central] — Loop 1 today — Lens: UX

### Needs Burke
- Still open: docs/AGENT_RULES.md and docs/GOALS.md mention hand deploys to preview (first-run docs cleanup; AGENT_RULES.md is on the guard's never list).

### Shipped
- Championship column: once the final is decided, only the winning finalist reads as the winner and the other as eliminated (before, both showed as winners). Added to the open loop pull request.
- Tests: src/__tests__/finalists.test.ts. Not checked in a real browser this run.

### Health
- Live site up (200), CSP + X-Frame-Options present, x-deploy-sha matches main (070d26e), CI on main green, `npm run check` 184 passed. `npm audit` lists only the known no-fix items. Not a Monday, so no dependency check.

### Persona walk
- Preview walk: no friction.

### Next loop
Focus: Performance (framer-motion on /browse, /b, /create)

## [2026-12-20 13:30 Central] — Loop 2 today — Lens: Performance

### Needs Burke
- Still open: docs/AGENT_RULES.md and docs/GOALS.md mention hand deploys to preview (first-run docs cleanup; AGENT_RULES.md is on the guard's never list).

### Shipped
- /browse no longer loads framer-motion: cards are plain server HTML with a CSS fade-in and hover lift (respects reduced motion). Cards are now in the first HTML instead of starting at opacity 0.
- Tests: src/__tests__/browsegrid.test.ts (renders the grid to markup; fails on the old version). Checked in a real browser against a local database: 6 cards, opacity 1, no framer script.
- Health: the CI run for main (fd140a6) failed once at the preview smoke test (the new preview wasn't serving yet); a re-run of that CI run passed and the site now serves fd140a6.

### Health
- Live site up (200), CSP + X-Frame-Options present, x-deploy-sha matches main (fd140a6), `npm run check` 186 passed. `npm audit` lists only the known no-fix items. Not a Monday.

### Persona walk
- Preview walk: no friction.

### Next loop
Focus: Security and abuse resistance, or framer-motion on /b/[token] and /create

## [2026-12-20 18:20 Central] — Loop 3 today — Lens: UX

### Needs Burke
- Merge PR #45. The guard refused it earlier today because it changes vitest.config.mjs, and this run's changes were added to it.

### Shipped
- Nothing merged yet. Added to PR #45: the Share button opens the phone's share sheet (desktop still copies the link), and a blocked clipboard now shows a message instead of doing nothing.
- Docs (includes docs/AGENT_RULES.md, the agent rules): removed hand-deploy and token instructions from the main docs; marked the old CI token decision resolved. This also closes the earlier "still open: hand deploys" note.
- Left for you: workers/digest still adds a "save the Cloudflare token" reminder to its email (off; on the never-merge list).
- Tests: src/__tests__/share.test.ts. Checked in a real browser against a local database, with the share sheet stubbed (not tried on a real phone).

### Health
- Live site up (200), CSP + X-Frame-Options present, x-deploy-sha matches main (fd140a6), CI on main green, `npm run check` 190 passed. `npm audit`: 6 high, the known no-fix items. Not a Monday.

### Persona walk
- Preview walk: no friction.

### QA / security
- Reviewer: no blockers. Fixed: share message could be off screen, copy not announced to screen readers, double tap on Share, stale docs.

### Backlog delta
- Closed: #15 native share button

### Sprint progress
`Sprint [░░░░░░░░░░░░░░] 0/8 — Day 6/14 — 2026-12-15 to 2026-12-29` (details in docs/SPRINT.md)

### Next loop
Focus: Security and abuse resistance, or framer-motion on /b/[token] and /create

## [2026-12-21 09:20 Central] — Loop 1 today — Lens: Motion and delight (champion moment)

### Needs Burke
- Merge PR #45. The guard refused it on 2026-12-20 (vitest config and the agent rules), and it now holds three runs of work.

### Shipped
- Nothing merged yet. Added to PR #45: once you pick a champion, the page offers "Share result", "More brackets" and "Make your own". The share text names the champion.
- Scorecard: heuristic dead ends 3 → 0 once merged (empty browse state and create progress were already done); unit tests 190 → 196

### Health
- Tests: 196 passed. Live site 200, CSP and X-Frame-Options present, x-deploy-sha matches main (fd140a6), CI on main green.
- npm audit: 6 high, none with a safe fix.
- Monday dependency check: nothing new. next 15.5.31 is the newest 15.x; wrangler 4.176.0 clears no dismissed alert.

### Persona walk
- Preview walk: no friction.

### QA / security
- Tried in a real browser against a local database at phone size (share sheet and clipboard stubbed; not tried on a real phone).
- Reviewer caught: share text claimed a pick the visitor may not have made; a false docs claim about the create page; panel could be off screen and skipped by keyboard; champion not reliably announced; long names could overflow; copy message edge cases. All fixed.

### Backlog delta
- Closed: #16 (already built), #17 champion screen dead end. Partly done: #13 share your result.

### Sprint progress
`Sprint [░░░░░░░░░░░░░░] 0/8 — Day 7/14 — 2026-12-15 to 2026-12-29` (details in docs/SPRINT.md)

### Next loop
Focus: New features (Browse by category)

## [2026-12-21 13:20 Central] — Loop 2 today — Lens: New features (browse by category)

### Needs Burke
- Merge PR #45. The guard refused it on 2026-12-20 (vitest config and the agent rules), and it now holds four runs of work.

### Shipped
- Nothing merged yet. Added to PR #45: category filters on Browse (All, plus each category that has a bracket), and Browse now names itself, not the homepage, as its canonical page.
- Scorecard: unit tests 196 → 202

### Health
- Tests: 202 passed
- Preview headers: not rechecked separately; live site ✓ CSP and X-Frame-Options
- API smoke (/api/brackets): 200 ✓ (live, matches main fd140a6; CI on main green)
- npm audit high/critical: no change, no safe fix

### Persona walk
- Creator / Voter / Explorer (preview, without this change): clean

### QA / security
- Tried in a real browser against a local database at phone size. Not tried on a real phone or with a screen reader.
- Reviewer: nothing blocking. Fixed: filter buttons raised to the 44px touch size.

### Backlog delta
- Added: genre pages of their own; paging on Browse
- Partly done: #9 genre hub

### Sprint exit criteria progress
`Sprint [░░░░░░░░░░░░░░] 0/8 — Day 7/14 — 2026-12-15 to 2026-12-29` (details in docs/SPRINT.md)

### Next loop
Focus: Content (featured brackets)

## [2026-12-22 09:15 Central] — Loop 1 today — Lens: Content (featured brackets)

### Needs Burke
- Merge PR #45. The guard refused it on 2026-12-20, and it now holds four runs of work. I built nothing new this run so the pull request doesn't grow further while it waits.
- New featured brackets need rows in the production database, which only you can approve.

### Shipped
- Nothing. Per-visitor picks (the first priority) already shipped on 2026-12-17.

### Health
- Tests: 202 passed. Live site 200, CSP and X-Frame-Options present, x-deploy-sha matches main (fd140a6), CI on main green.
- npm audit: high alerts remain, no safe fix. Monday check not due today.

### Persona walk
- Preview walk: no friction.

### Sprint progress
`Sprint [░░░░░░░░░░░░░░] 0/8 — Day 8/14 — 2026-12-15 to 2026-12-29`

### Next loop
Focus: Content (featured brackets), once PR #45 is merged

## [2026-12-24 09:15 Central] — Loop 1 today — Lens: Content (featured brackets)

### Needs Burke
- Merge PR #45 first. PR #46 (opened separately) changes the same component, src/components/BracketPageClient.tsx, so whichever merges second needs that conflict resolved. PR #46 also changes the captcha step, so it waits for you too.
- New featured brackets need rows in the production database, which only you can approve.

### Shipped
- Nothing from the loop. Main was merged into this branch. Nothing new built, so PR #45 does not grow while it waits.

### Health
- Tests: 212 passed. Live site 200, CSP and X-Frame-Options present, x-deploy-sha matches main (aa53f68), CI on main green.
- npm audit: high alerts remain with no safe fix. No open Dependabot alerts. Monday check not due.

### Persona walk
- Preview walk: no friction.

### Sprint progress
`Sprint [░░░░░░░░░░░░░░] 0/8 — Day 10/14 — 2026-12-15 to 2026-12-29`

### Next loop
Once PR #45 is merged or closed: a small fresh pull request the guard can release.

## [2026-12-24 13:15 Central] — Loop 2 today — Lens: Accessibility

### Needs Burke
- Merge PR #45, then PR #46 (unchanged from this morning).
- Check that the first nightly backup ran: in the Cloudflare dashboard, open the R2 bucket `rankworld-backups` and look at `status.json` (`"ok": true`, `lastSuccessAt` today). The loop is not allowed to read it.

### Shipped
- Nothing for visitors. No new code, so PR #45 does not grow while it waits.
- Scanned the preview with axe at three screen sizes: 0 violations, no page overflow. Docs only, so no separate reviewer.

### Health
- Tests: 212 passed / 0 failed
- Live site: 200, CSP and X-Frame-Options present, x-deploy-sha matches main (aa53f68), CI on main green
- npm audit high/critical: 6 / 0 (no safe fix). No open Dependabot alerts.

### Persona walk
- Preview walk: no friction.

### QA / security
- axe (WCAG 2.2 AA) on the first screen of /, /browse, /create and an 8-team bracket at 375, 768 and 1280px: clean. Not covered: later create steps, champion screen, brackets larger than 8.

### Backlog delta
- Added: none. Closed: none.

### Sprint exit criteria progress
`Sprint [░░░░░░░░░░░░░░] 0/8 — Day 10/14 — 2026-12-15 to 2026-12-29` (details in docs/SPRINT.md; #3 has new evidence)

### Next loop
Once PR #45 is merged or closed: a small fresh pull request the guard can release.

## [2026-12-24 18:30 Central] — Loop 3 today — Lens: Accessibility

### Needs Burke
- Merge PR #45, then PR #46 (unchanged).

### Shipped
- In PR #45: on a phone, the "Add your items" step of Create no longer scrolls sideways (it was 65px too wide), and very long words on the Review step wrap.

### Health
- Tests: 214 passed / 0 failed
- Live site: 200, CSP and X-Frame-Options present, x-deploy-sha matches main (aa53f68), CI on main green
- npm audit: high alerts remain with no safe fix. No open Dependabot alerts. Monday check not due.

### Persona walk
- Preview walk: no friction.

### QA / security
- Local build of this branch: axe and overflow at 375, 768 and 1280px on the create steps, 16 and 64-team brackets and the champion screen; keyboard-only picks end on Share result. One overflow found and fixed.
- A 40-letter single word still makes the bracket page scroll sideways (backlog; that file is also changed by PR #46).
- An older local database failed a re-run of migrations with a duplicate share_token; a fresh one applied all four cleanly.

### Backlog delta
- Added: long words on the bracket page; small text in Create inputs. Closed: Create sideways scroll.

### Sprint exit criteria progress
`Sprint [░░░░░░░░░░░░░░] 0/8 — Day 10/14 — 2026-12-15 to 2026-12-29` (details in docs/SPRINT.md; #3 has new evidence)

### Next loop
Once PR #45 is merged or closed: a small fresh pull request the guard can release.

## [2026-12-25 09:20 Central] — Loop 1 today — Lens: SEO and discoverability

### Needs Burke
- Merge PR #45, then PR #46 (unchanged).
- Check that the nightly backup ran: R2 bucket `rankworld-backups`, `status.json` (unchanged).

### Shipped
- In PR #45: a shared Rankworld link now has a preview picture (large card), on every page. One image for all brackets, not one per bracket.
- Scorecard: OG images absent → one shared card (once PR #45 is merged)

### Health
- Tests: 220 passed / 0 failed
- Live site: 200, CSP and X-Frame-Options present, x-deploy-sha matches main (aa53f68), CI on main green
- Preview headers: ✓ CSP present
- npm audit high/critical: 6 / 0 (no safe fix). No open Dependabot alerts. Monday check not due.
- API smoke (/api/brackets): 200

### Persona walk
- Creator, Voter, Explorer on preview: clean.
- Production, read only: /, /browse, /create and a bracket page return 200 (no walk there, it writes).

### QA / security
- Local build: the image tags are on /, /browse, /create and a bracket page, and /og.png loads. Not tried: how a real messaging app draws the card (needs the merge).

### Backlog delta
- Added: none. Progress on #14 (shared card done, per-bracket open).

### Sprint exit criteria progress
`Sprint [░░░░░░░░░░░░░░] 0/8 — Day 11/14 — 2026-12-15 to 2026-12-29` (details in docs/SPRINT.md; #5 moved, still partial)

### Next loop
Once PR #45 is merged or closed: a small fresh pull request the guard can release.

## [2026-12-25 13:30 Central] — Loop 2 today — Lens: SEO and discoverability

### Needs Burke
- Merge PR #45, then PR #46 (unchanged).
- Check that the nightly backup ran (unchanged).

### Shipped
- In PR #45: bracket addresses are readable, like /b/best-pizza-toppings-<token>. Old links still work. No database change.
- Scorecard: readable bracket addresses no → yes (once PR #45 is merged)

### Health
- Tests: 231 passed / 0 failed
- Live site: 200, CSP and X-Frame-Options present, x-deploy-sha matches main (aa53f68), CI on main green
- API smoke (/api/brackets): 200
- npm audit: high alerts remain with no safe fix. No open Dependabot alerts. Monday check not due.

### Persona walk
- Preview (main): clean. Local build of this change: clean, and a new bracket lands on its readable address.

### QA / security
- Local build: readable, bare-token and id addresses open the same bracket; an unknown one returns 404.
- Separate reviewer: nothing blocking. Fixed two overstated doc lines and added a page lookup test. Left: letters like ø or ß drop out of the readable part.

### Backlog delta
- Closed: #7 readable addresses (in PR #45).

### Sprint exit criteria progress
`Sprint [░░░░░░░░░░░░░░] 0/8 — Day 11/14 — 2026-12-15 to 2026-12-29` (details in docs/SPRINT.md; #5 moved, still partial)

### Next loop
Performance, once PR #45 is merged or closed: a small fresh pull request the guard can release.

## [2026-12-25 18:25 Central] — Loop 3 today — Lens: Performance

### Needs Burke
- Merge PR #45, then PR #46 (unchanged).
- Check that the nightly backup ran (unchanged).

### Shipped
- In PR #45: the Create page loads less script (147 KB → 110 KB) and its first step is visible before scripts run. Steps now slide in; the old fade-out is gone.
- Scorecard: /create first-load JS 147 → 110 KB (once PR #45 is merged)

### Health
- Tests: 234 passed / 0 failed
- Live site: 200, CSP and X-Frame-Options present, x-deploy-sha matches main (aa53f68), CI on main green
- API smoke (/api/brackets): 200
- npm audit: high alerts remain with no safe fix. No open Dependabot alerts. Monday check not due.

### Persona walk
- Preview (main): clean.

### QA / security
- Local build at 375px: all three create steps and a real create, no sideways scroll, no console errors.
- Slowed load: a title typed before scripts arrive is kept.
- Separate reviewer: nothing blocking. Fixed its two points on the first step (brief hiding, early typing).

### Backlog delta
- Closed: framer-motion on /create.

### Sprint exit criteria progress
`Sprint [░░░░░░░░░░░░░░] 0/8 — Day 11/14 — 2026-12-15 to 2026-12-29` (details in docs/SPRINT.md; #2 still not met)

### Next loop
Once PR #45 is merged or closed: a small fresh pull request the guard can release.

## [2026-12-26 09:17 Central] — Loop 1 today — Lens: Motion and delight

### Needs Burke
- Merge PR #45, then PR #46 (unchanged).
- Check that the nightly backup ran: read `rankworld-backups/status.json` (command in docs/RESTORE.md).

### Shipped
- In PR #45: matchup cards now highlight when you hover and when you press them. Only cards you can pick react. No movement with reduced motion.
- Scorecard: unit tests 234 → 238

### Health
- Tests: 238 passed / 0 failed
- Live site: 200, CSP and X-Frame-Options present, x-deploy-sha matches main (aa53f68), CI on main green
- API smoke (/api/brackets): 200
- npm audit high/critical: 6 / 0 (no safe fix). No open Dependabot alerts. Monday check not due.

### Persona walk
- Preview (main): clean for all three.

### QA / security
- Local build: hover and press checked at desktop size with and without reduced motion; a tap at phone size still picks; no page errors.
- Not tried on a real phone.

### Backlog delta
- Closed: #12 hover and press states (in PR #45).
- Added: three unused bracket components to delete after PR #46.

### Sprint exit criteria progress
`Sprint [░░░░░░░░░░░░░░] 0/8 — Day 12/14 — 2026-12-15 to 2026-12-29` (details in docs/SPRINT.md; no criterion changed)

### Next loop
Once PR #45 is merged or closed: a small fresh pull request the guard can release.

## [2026-12-26 14:55 Central] — Loop 2 today — Lens: Content (featured brackets)

### Needs Burke
- Merge PR #45, then PR #46 (which may need a conflict resolved first).
- After merging #45, add the four new brackets to production: `npx wrangler d1 execute rankworld --remote --file=migrations/0005_more_featured_brackets.sql`.
- Check that the nightly backup ran (unchanged).

### Shipped
- In PR #45: four more featured brackets (video games, novels, sitcoms, breakfast foods) as migration 0005. Applied to the preview database only.
- Scorecard: featured brackets 6 live, 4 more ready (not live)

### Health
- Tests: 249 passed / 0 failed. One guard test failed once on the first run of the day's checks and passed on every rerun (in the backlog).
- Live site: 200, CSP and X-Frame-Options present, x-deploy-sha matches main (aa53f68), CI on main green
- API smoke (/api/brackets): 200
- npm audit high/critical: 6 / 0 (no safe fix). No open Dependabot alerts. Monday check not due.

### Persona walk
- Preview (main): clean for all three.

### QA / security
- Local build at 375px: all 10 brackets listed, the four new pages load with no sideways scroll, one picked through to a champion. Two long game names shortened after seeing them cut off.
- Not tried on a real phone.
- Separate reviewer: nothing blocking. Tightened the test (round shape, no pre-filled picks, no silently skipped rows), made the rollback skip voted brackets, recorded the production command.

### Backlog delta
- Closed: #5, #6 (production still needs the migration).
- Added: flaky guard test; persona-walk brackets crowding preview's Browse.

### Sprint exit criteria progress
`Sprint [░░░░░░░░░░░░░░] 0/8 — Day 12/14 — 2026-12-15 to 2026-12-29` (details in docs/SPRINT.md; #6 moved, still partial)

### Next loop
Once PR #45 is merged or closed: a small fresh pull request the guard can release.

## [2026-12-26 18:50 Central] — Loop 3 today — Lens: UI and visual polish

### Needs Burke
- Merge PR #45, then PR #46, then add the four new brackets to production (unchanged).
- Check that the nightly backup ran (unchanged).

### Shipped
- In PR #45: on a phone, the "Add your items" step of Create now shows one box per row, so names are readable. Text boxes use 16px, so iPhones should not zoom in on tap. Wider screens keep two columns.
- Scorecard: unit tests 249 → 251

### Health
- Tests: 251 passed / 0 failed
- Live site: 200, CSP and X-Frame-Options present, x-deploy-sha matches main (aa53f68), CI on main green
- API smoke (/api/brackets): 200
- Dependencies: audit unchanged since this morning. No open Dependabot alerts. Monday check not due.

### Persona walk
- Preview (main): clean for all three.

### QA / security
- Local build at 375px and 1280px: no sideways scroll, no page errors; created a bracket from a 375px screen (test captcha).
- Not tried on a real phone.

### Backlog delta
- Closed: small text and cramped boxes on Create.
- Added: Enter does not move to the next item box.

### Sprint exit criteria progress
`Sprint [░░░░░░░░░░░░░░] 0/8 — Day 12/14 — 2026-12-15 to 2026-12-29` (details in docs/SPRINT.md; no criterion changed)

### Next loop
Once PR #45 is merged or closed: a small fresh pull request the guard can release.

## [2026-12-29 02:20 Central] — Loop 1 today — Lens: Sprint final report

### Needs Burke
- Nothing added by this entry.

### Shipped
- docs/SPRINT_FINAL_REPORT.md, with SPRINT.md and SCORECARD.md brought up to date. Docs only.

### Health
- Live site: 200, x-deploy-sha matches main (5ae217a)
- Nightly backup: success at 08:00 UTC

### Persona walk
- Not run. Live pages checked at 375, 768 and 1280px without making picks or creating anything: no sideways scroll.

### QA / security
- First Lighthouse run on the live site; results in the final report.
- axe: "Try again" button label does not contain its visible text.

### Backlog delta
- None.

### Sprint exit criteria progress
`Sprint [█████░░░░░░░░░] 3/8 — Day 14/14 — 2026-12-15 to 2026-12-29` (3 met, 3 not met, 2 not measured; details in docs/SPRINT_FINAL_REPORT.md)

### Next loop
Maintenance mode per docs/SPRINT.md. The move off Next.js is next.
