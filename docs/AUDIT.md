# Audit — Step 1

Written 2026-12-14. No code changed in this step.

---

## What is here now

Rankworld is a pure frontend Next.js 15 app:
- One hardcoded bracket: "Best Sports Movie Ever" (64 teams, 5 rounds per side)
- All state lives in `useState` — lost on page refresh
- No backend, no database, no auth, no API routes
- Deployed to Cloudflare Pages (project: `rankworld`)
- Dependencies: Next.js 15.5.25, Framer Motion 11.15, Tailwind, Lucide React
- Security agent is active (Dependabot-style `security-fix.yml` pushes to this repo)

What does not exist yet: user accounts, user-created brackets, sharing, leaderboard, any persistence.

---

## PRODUCTION_CHECKLIST score

Most items are N/A until the backend exists. Scoring what applies now.

### Section 0 — Before touching anything
- [x] Audit first — done (this document)
- [x] Write goals — docs/GOALS.md
- [x] Write working rules — docs/AGENT_RULES.md
- [x] Name what is irreplaceable — user bracket data (once it exists); currently nothing
- [x] Start a decisions log — DECISIONS.md
- [x] Start a bug list — BUGS.md

### Section 1 — Every commit is checked
- [ ] One command runs every check — **not done.** `package.json` has only `dev`, `build`, `start`, `lint`. No `check` script, no test runner, no type-check in a single command.
- [ ] Main paths have E2E tests — **not done.** No tests at all.
- [ ] Bad input is 4xx — N/A (no backend yet)

### Section 2 — Nothing reaches users unchecked
- [ ] Two environments — **not done.** Only one Cloudflare Pages project (`rankworld`).
- [ ] One pipeline — **not done.** Deploys are manual (`npx wrangler pages deploy`).
- [ ] Live checks — **not done.**
- [ ] Automatic rollback — **not done.**
- [ ] Nobody deploys by hand — **not done.** Currently only manual.
- [x] Dependency alerts — **done.** `security-fix.yml` runs and pushes fixes.
- [ ] Main branch protected — **not done.** Private repo; GitHub free plan cannot protect branches.

### Section 3 — Data can be got back
- N/A — no persisted data yet. All state is client-side.

### Section 4 — Secrets and access
- [x] No secret in repo — no secrets needed yet; nothing stored.
- N/A — no tokens, no rotation needed.

### Section 5 — Sign-in and security
- [ ] Security headers — **not done.** Cloudflare Pages serves no custom headers. No HSTS, no CSP, no X-Content-Type-Options.
- [x] Output escaped — React escapes by default; nothing user-typed reaches the DOM as raw HTML.
- N/A — no auth, no redirects, no server-trusted numbers.

### Section 6 — Cost
- [x] No paid actions — nothing costs money yet.
- [ ] New recurring costs need approval — **no process exists** yet.

### Section 7 — Knowing when it is broken
- [ ] Errors stored — **not done.** No error tracking.
- [ ] Daily report — **not done.**
- [ ] Full outage detection — **not done.** A complete outage is undetectable.

### Section 8 — AI model
- N/A — no AI in product.

### Section 9 — Docs
- [ ] README — file exists but is minimal (auto-generated Next.js README, not updated).
- [ ] CONTRIBUTING — **not done.**

### Section 10 — Working with AI agent
- [x] Charter written — docs/AGENT_RULES.md, docs/GOALS.md
- [x] Doesn't stop for one blocked item — digest Worker is blocked but Step 1 proceeded
- [ ] Daily digest — **not done** (blocked on Cloudflare token)
- [ ] Reviewer subagent — **not done** yet; will be set up before first code push in Step 3

**Summary:** 8 items done/N/A, ~20 items to build once the backend exists. No critical gaps for the current state (pure frontend), but the missing CI pipeline and security headers should be fixed early.

---

## First-time user friction walk-through

Landing at rankworld.net or rankworld.pages.dev today:

1. **No context.** You land directly in the bracket. There is no headline explaining what Rankworld is, no instructions on what to do first, no value proposition.
2. **Instructions are tiny and easy to miss.** "Click a team to advance them →" is in 12px monospace gray at the top. Easy to overlook.
3. **64 teams is overwhelming.** The first-time experience drops you into a 64-team sports movies bracket. Most people won't recognize most of the movies. There is no smaller "try it" version.
4. **Can't create your own bracket.** The only bracket is hardcoded. The core value prop ("rank anything") is entirely absent.
5. **No sharing.** There is no URL that lets you send your picks to a friend.
6. **Progress is lost on refresh.** No indication that this is the case. Users who close the tab lose their work silently.
7. **No mobile affordance.** On a phone, the bracket extends horizontally with no pinch-to-zoom hint, no "scroll right" indicator. The bracket itself is usable once you find it, but the entry is jarring.
8. **No navigation.** No way to get "home," no login, no way to see other brackets.
9. **Reset is hidden.** The reset button is small gray monospace text. No confirmation dialog — a misclick loses all progress.

**Highest-priority fixes for the redesign:**
1. Landing page with a tagline and CTA ("Create a bracket")
2. Create-your-own flow
3. Shareable bracket URLs (key to growth)
4. Persistence (autosave to localStorage at minimum, DB once auth exists)

---

## Data model review for scale

**Current:** No database. All data is `BracketData` in client memory.

**Target data model for the redesign:**

Option A — JSON blob per bracket (recommended):
```
brackets table:
  id          TEXT PRIMARY KEY  (nanoid)
  owner_id    TEXT              (session token or user id)
  title       TEXT
  category    TEXT
  data        TEXT              (JSON: full BracketData including all picks)
  created_at  INTEGER           (unix timestamp)
  updated_at  INTEGER
  is_public   INTEGER           (0/1)
  share_token TEXT              (random slug for sharing)

users table (phase 2):
  id          TEXT PRIMARY KEY
  email       TEXT UNIQUE
  password_hash TEXT
  created_at  INTEGER

sessions table:
  token       TEXT PRIMARY KEY  (random, hashed at rest)
  user_id     TEXT
  expires_at  INTEGER
```

Option B — normalized rows per match: separate `matches` table with one row per matchup. Better for analytics across brackets; worse write performance; more complex queries.

**Recommendation: Option A.** Each bracket is ~2–3KB of JSON. D1 handles this easily.

Scale estimates (Option A):

| Scale | Brackets | Storage | D1 row reads/day | D1 row writes/day | Within free tier? |
|-------|----------|---------|-------------------|--------------------|-------------------|
| 1K | 1,000 | ~3MB | ~10K | ~1K | Yes (5GB / 25M reads / 100K writes free) |
| 100K | 100,000 | ~300MB | ~1M | ~100K | Yes (at the write limit — add caching) |
| 1M | 1,000,000 | ~3GB | ~10M | ~1M | No — writes exceed free tier (~$0.25/M writes beyond free); reads and storage fine |

At 1M brackets, cost is roughly $0.25–$1/month extra for writes. Well within the $5/month target.

**Verdict:** JSON blob model, D1, Cloudflare Pages Functions for the API. No external services needed. Stays near $0/month until meaningful traffic, and within $5/month past 1M brackets.

---

## Open questions for Burke (held for digest)

1. **Cloudflare token** — needed to create the digest Worker and set up the preview environment. (See DIGEST.md.)
2. **Domain** — rankworld.net is in use. Is that the target domain, or is a new one being considered? (Step 5 decision, not blocking now.)
3. **Auth scope** — should anonymous users be able to create brackets (saved by session), or is an account required? This affects the create flow design.
