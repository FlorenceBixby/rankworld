# Decisions

Every choice someone will later ask "why?" about. One row: what, and the reason in plain words.

| # | Date | Decision | Reason |
|---|------|----------|--------|
| 1 | 2026-12-14 | Store brackets as JSON blob (one row per bracket) rather than normalized rows per match | Cheap reads/writes, simple leaderboard queries, easy to extend fields; analytics can be derived from the blob; D1 handles millions of 2KB rows without issue |
| 2 | 2026-12-14 | Session-based auth first (no passwords), upgrade to email/password later | Reduces scope for initial launch; session tokens over WebCrypto are already proven in the codebase |
| 3 | 2026-12-14 | Daily digest Worker is a blocked item — needs Cloudflare token from Burke | Cannot create a new Cloudflare Worker without the token; will be batched in the first digest. **Replaced:** no daily or "needs you" emails (Burke, 2026-12-23; docs/DECISIONS.md, same date). |
| 4 | 2026-12-14 | Keep existing hardcoded sports-movies bracket as the demo/example bracket | Gives new visitors something to click immediately; zero onboarding friction |
| 5 | 2026-12-14 | DEFAULTED — Design direction: Direction A (Dark Arena) | Burke's answers confirmed: deploy 2-3 directions, recommend one, build recommendation if no reply in 24h. Dark Arena extends existing brand, best readability for bracket-heavy UI, most focused. Burke can override. **Replaced:** Burke chose Direction B, Studio Light, on 2026-12-14 (docs/DESIGN.md). |
| 6 | 2026-12-14 | DEFAULTED — Anonymous create with session tokens; Turnstile for abuse prevention | Burke confirmed anonymous-first; Turnstile is Cloudflare-native, free, adds no latency on Pages. |
| 7 | 2026-12-14 | DEFAULTED — rankworld.net domain; note .com availability in digest | Burke confirmed rankworld.net. .com is likely taken/expensive; noting in digest per instruction. |
| 8 | 2026-12-14 | DEFAULTED — Design mockups published as Claude artifacts (not Cloudflare Pages) | Wrangler not authenticated, no token in Keychain; artifacts give Burke immediate access while token is set up. |
| 9 | 2026-12-14 | DEFAULTED — API routes as Next.js Route Handlers (edge runtime) | Already proven in the codebase architecture; no new infrastructure needed. |
| 10 | 2026-12-14 | DEFAULTED — Skip next lint, use tsc --noEmit as CI check | ESLint 10 incompatible with next lint's legacy API. TypeScript check catches the same real errors; lint can be added separately later. |
| 11 | 2026-12-14 | DEFAULTED — In-process rate limiter (not KV) | No Cloudflare auth yet. Worker-instance map is good enough for now; will reset per cold start. Replace with D1 counter when token is available. |
| 12 | 2026-12-14 | DEFAULTED — Static regex moderation (no ML) | No external moderation API budget. Static word-list catches the obvious cases; upgradeble to perspective API later. |
| 13 | 2026-12-14 | DEFAULTED — MailChannels for digest email | Burke explicitly excluded Resend (memory: feedback_avoid_resend). MailChannels is free on Cloudflare Workers. **Replaced** as in 3: no digest email. Resend stays excluded. |
| 14 | 2026-12-14 | DEFAULTED — R2 for nightly backups | Free tier covers small D1 exports; Cloudflare-to-Cloudflare reads have no egress. Backup Worker pending token. **Done** 2026-12-23 (docs/DECISIONS.md). |
| 15 | 2026-12-14 | BLOCKED — Cloudflare token not found in Keychain under 'cloudflare-workers-token' | Burke saved it with `security add-generic-password -s cloudflare-workers-token -w` but it's not retrievable. Burke needs to run: gh secret set CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID manually. **Resolved:** CI has its own token (docs/DECISIONS.md, first entry). |
| 16 | 2026-12-15 | Turnstile test keys set on preview env only | Real secret on prod; test secret (always-pass) on preview only. Allows CI smoke tests and manual preview testing without solving CAPTCHA. |
| 17 | 2026-12-15 | SSR via server components; 'use client' surface limited to interactive islands | Required for SEO: Google can't index client-rendered content. Pattern: server component fetches data + renders static HTML; client component handles interactions. |
| 18 | 2026-12-15 | Security headers via next.config.ts headers() not _headers file | @cloudflare/next-on-pages Worker intercepts before Cloudflare Pages _headers applies. next.config.ts headers() are set by the Next.js Worker on every response. **Replaced** by docs/DECISIONS.md, 2026-12-15 "Security headers moved to middleware.ts"; both files must send the same policy (2026-12-29). |
| 19 | 2026-12-15 | 6 featured brackets seeded in D1 (prod + preview) | Site had no content; strangers bounced. Featured brackets from cited sources (RT, IMDb, Rolling Stone, AFI) provide credible seeding debate. Research in docs/research/. |
| 20 | 2026-12-15 | Automated work using wrangler OAuth session until scoped token saved to Keychain | Burke asked to stop using OAuth session; will switch to `security find-generic-password -s cloudflare-rankworld-token -w` once he saves the scoped token. Digest reminds daily. **Replaced** by docs/AGENT_RULES.md, "Secrets and credentials": only CI publishes, with its own token. |
- 2026-12-15 Loop 1: SEO lens first (weakest scorecard area); sitemap is dynamic from D1 (no build step); canonical host defaults to rankworld.net per robots.txt, overridable via env.
- 2026-12-15 Loop 2: homepage motion moved from framer-motion to CSS; SSR opacity:0 was gating LCP on hydration. No local prod deploy while CI is red (AGENT_RULES: prod only via CI).

## 2026-12-16 — Vote fix
- Kept Turnstile on every vote and fixed the client to send a token; relaxing the server check would have weakened abuse protection.
- `advanceTeam` only accepts a winner present in a fully seeded match and stores the server's team record; the client-supplied name was previously written to D1 as-is.
- `--text3` darkened #a1a1aa → #6b6b73 and `--accent-dim` 0.07 → 0.05; smallest token changes that pass 4.5:1 on every surface they're used on.


## 2026-12-19 — Pick rate limit: 600/min/IP and 120/min/visitor
A 64-team bracket is 63 picks. Burke's review: 120/min per IP would block friends sharing Wi-Fi or a mobile network (two full brackets = 126 picks), so the IP limit is 600/min and each visitor (rw_session cookie) gets 120/min, which still stops scripts. The IP is counted on every request, whatever the cookie says; requests without a cookie are limited by IP only. Counted separately from bracket creation. Limits live in each Worker instance's memory, so they are approximate and reset on a cold start, like the create limit. Over the limit the API returns 429 with Retry-After and the page says "Slow down a sec".

## 2026-12-19 — No Vercel stack
Burke's rule for all his projects. It is in docs/AGENT_RULES.md, and the "Type check + tests" job runs `scripts/no-vercel.mjs`. Rankworld is built on Next.js today, so what it already has is listed in `scripts/no-vercel.exceptions.json`, by name and file, without versions. The list may only shrink; it goes when the site moves off Next.js.

## 2026-12-19 — Focus after keyboard pick
Done from an effect after the new bracket renders (a timer was rejected on 2026-12-18). A new keypress replaces an older pending move, so a failed pick cannot block a retry. Focus is only rescued if it was lost (on body or the pressed slot); a failed pick is detected because the pressed slot is still pickable, and any pointer press or 30 seconds clears the pending move. Target order: next slot after the picked match, else a slot the pick unlocked, else the first pickable slot, else the bracket region.

- 2026-12-20: BrowseGrid is now a server component with CSS animation (cards visible in first HTML, no JS needed). vitest.config.mjs gets `oxc.jsx.runtime: automatic` so a component can be rendered to markup in a test. Rollback: revert the PR.

- 2026-12-20: Share sheet only on touch devices (`pointer: coarse`), so desktop keeps one-click copy. Closing the sheet does not fall back to copying. Rollback: revert the PR.

- 2026-12-21: Browse category filters are plain `?category=` links on the existing page, not new genre pages (new Next.js files are ruled out). Only the create page's category list is offered. /browse now sets its own canonical URL; it was inheriting the homepage's. Rollback: revert the PR.

- 2026-12-25: link previews use one static image (public/og.png) for every page. The easy way to draw one per bracket is `next/og` in a new file, which the no-Vercel rule bars, so it waits for the move off Next.js. Undo: revert the commit. **Replaced** by docs/DECISIONS.md, 2026-12-30 "A share picture for each public bracket".

- 2026-12-25: bracket addresses are /b/<title-slug>-<share token>, read from the existing route. No slug column, so no migration and no new Next.js file. The token alone and the id still work, and the canonical link names the slug address, so a made-up slug in front of a real token points back to the true one. A title with no a–z letters or digits left after normalising keeps the bare token. GOALS.md shows the address without a token; dropping it would need a slug column and a production migration. Undo: revert the commit; shared slug links would then 404.

- 2026-12-26: the four new featured brackets are a migration (0005) with fixed ids and INSERT OR IGNORE, so it can be run twice and undone by id. Lists and seeding are editorial picks. Applied to rankworld-preview only; production waits for Burke. The app works with or without it (the new test does expect the file). Undo: the rollback statement at the top of the file.

- 2026-12-29: page details. /create names its title, description and address with plain React 19 tags (`src/components/PageHead.tsx`), because the page is a client component and new Next.js files are ruled out; the layout no longer has defaults for them. The bracket page shares one lookup with its metadata and waits one timer tick, so the title is sent in `<head>`: Next.js 15's edge build always streams metadata, whoever asks, and `htmlLimitedBots` is ignored there. After the move off Next.js the bracket page can use PageHead too and the wait goes. The icon is the logo's R on the accent blue. Rollback: revert the PR.

- 2026-12-30: the merge guard accepts answers from `gh` up to 256 MB (Node stops at 1 MB by default, and the list of closed pull requests has passed that). Raising the limit was picked over asking for fewer fields, so the guard keeps deciding on exactly the same data; GitHub allows at most 100 entries a page, far below 256 MB. The list now ends at an empty page, not a short one, and an empty first page refuses. Undo: revert the PR.
- 2026-12-29: the champion has no status of its own any more; the panel that takes focus after the last pick names it once. A tap while a pick is saving is still not queued: the slot says "Saving…" and a screen reader is told once. What was saved since a bracket page arrived is kept in memory, so Back then Forward shows it; a page the browser brings back from history also asks the site for the bracket again. A pick request is given up after 20 seconds. Undo: revert the commit.
