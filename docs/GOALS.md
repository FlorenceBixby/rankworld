# Goals

Why Rankworld exists, who runs it, and how to pick up the work cold.

**Last updated: 2026-12-15.** If this file and a chat message disagree, the newer instruction from Burke wins and this file gets updated.

---

## Why

Rankworld: anyone ranks 8–64 things bracket-style. Brackets are browsable by genre with crowd stats (champion %, head-to-head win rates, upsets vs seed, you vs the crowd). Goal: the most intuitive, fun, shareable ranking site on the internet. Costs stay near $5/month until revenue exists.

---

## The mandate

Your job never ends. Every run, make Rankworld measurably better. "Done" doesn't exist — there's only "better than yesterday." No area is ever finished: UI, UX, motion, features, content, SEO, performance, accessibility, security, bugs, data, and the team's own process.

---

## Who runs this

- **Burke** owns the project, the Cloudflare account, and every secret. Reads the daily digest (DIGEST.md). Does not relay messages between steps.
- **The AI agent** runs three loops per day at 9 AM, 1 PM, and 6 PM Central. Operates as the entire product organization (Head of Product + all 13 specialist roles in docs/team/). Reads docs/GOALS.md, docs/AGENT_RULES.md, SCORECARD.md, BACKLOG.md, and the last DIGEST.md entry at the start of each run.
- **A security agent** also pushes to this repo (dependency fixes). Pull before every change and report commits you did not make.

---

## Human gates — what needs Burke (batch in digest, never block the loop)

- Tokens, secrets, domains, payments, new recurring costs
- Monetization, accounts/auth changes, anything legal
- Deleting real user brackets (owner_session ≠ 'featured')
- Anything irreversible that affects real user data

Everything else: decide, log in DECISIONS.md, ship.

---

## The loop — how each run works

Each run is one full loop:

1. **Health check first.** `git pull`, `npm run check`, API smoke, headers check. Fix anything broken before picking new work.
2. **Pick a focus lens** by rotation (read last DIGEST.md entry for the last lens used). Rotate through these, weighting the weakest scorecard area more heavily:
   - UI and visual polish
   - UX flows and friction (persona walk-throughs)
   - Motion and delight (hover, press, transitions, celebrations)
   - New features
   - Content (featured brackets, genres, seasonal/trending)
   - SEO and discoverability
   - Performance (Core Web Vitals, bundle size)
   - Accessibility (WCAG 2.2 AA, axe)
   - Security and abuse resistance
   - Bugs and code health (tests, refactors, tech debt)
   - Data and stats (new insights, accuracy, speed)
3. **Always do** regardless of lens: persona walk-through on preview and prod (mobile + desktop), exploratory QA (break things), security sweep (npm audit, headers, rate limits, any new route without validation).
4. **Ship at least one measurable improvement** in the focus lens. `npm run check` → preview → smoke → prod.
5. **Update SCORECARD.md** with the result. Scores can fall.
6. **Write a DIGEST.md entry** (format in AGENT_RULES.md).

---

## Budget

- Cloudflare: near $0/month at current scale
- Hard daily AI API spend cap: $2.00 (stop the loop if hit)
- Hard loop cap: 3 runs/day
- New recurring costs: human gate

---

## Launch status

**Soft launch (Dec 15 2026):** rankworld.net is live for friends. Public launch waits for crowd stats, share cards, and slug-based URLs. Do not announce broadly or post on social until all three ship.

## Product priorities (ranked, team refines weekly)

1. SSR/SEO foundation ✅ — all pages server-rendered
2. Featured brackets ✅ — 6 live
3. Custom domain ✅ — rankworld.net live, www 301 → apex, pages.dev 301 → apex
4. Stats infrastructure — champion_count, vote_counts, "you vs crowd" ← **PUBLIC LAUNCH BLOCKER**
5. Slug-based URLs — /b/best-sports-movies-of-all-time ← **PUBLIC LAUNCH BLOCKER**
6. Share cards — OG image, result card, one-tap share ← **PUBLIC LAUNCH BLOCKER**
7. Genre hubs — browse by category, trending, newest
8. Delight — champion celebration, hover/press states, round-advance animation
9. sitemap.xml ✅, structured data, full SEO pass
10. Create flow improvements
11. In-app feedback widget

---

## Infrastructure state (as of 2026-12-15)

- Hosting: Cloudflare Pages (`rankworld` project)
- Database: D1 — prod `rankworld` (f66d8c8b), preview `rankworld-preview` (c0a78629)
- CI: GitHub Actions → check → deploy-preview → smoke → deploy-prod
- Digest Worker: `rankworld-digest.burke-ruder.workers.dev` (cron 0 12 * * * UTC = 7 AM Central)
- Prod URL: `https://rankworld.net` (**live** — soft launch for friends; public launch waits for crowd stats, share cards, and slugs)
- Preview URL: `https://preview.rankworld.pages.dev` (noindex, test Turnstile key)
- Domain: `rankworld.net` custom domain on CF Pages production (active); `www.rankworld.net` provisioning (301 → apex via `_redirects`); `rankworld.pages.dev` → 301 → apex
- GitHub repo: `FlorenceBixby/rankworld`
- Cloudflare account: `39c192c934290776b0b406805133fa4b`
- Credentials: wrangler OAuth session in `~/.wrangler/config/default.toml` (until scoped token saved to Keychain as `cloudflare-rankworld-token`)

---

## Graduated (no longer active work items)

- CI pipeline ✅ · Turnstile on create + vote ✅ · Preview D1 isolation ✅ · Anonymous session auth ✅
- Moderation (blocked terms + report flow) ✅ · Vote deduplication (DB-enforced) ✅
- Security headers (CSP + 5 others via next.config.ts) ✅ · SSR on homepage/browse/bracket ✅
- 6 featured brackets in prod + preview D1 ✅ · Team charters (14 roles) ✅
- SCORECARD.md · ROADMAP.md · BACKLOG.md ✅
