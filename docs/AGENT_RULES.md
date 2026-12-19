# Agent Rules

How work is done in this repo. Rules have reasons because a rule without one gets dropped the first time it's inconvenient.

The goals these rules serve are in [GOALS.md](GOALS.md).

---

## The mandate

**14-day sprint ending 2026-12-29** (or earlier when all 8 exit criteria in docs/SPRINT.md pass). Every run makes Rankworld measurably better toward those criteria. When all 8 pass, switch to MAINTENANCE MODE (see docs/SPRINT.md). Run three loops per day (9 AM, 1 PM, 6 PM Central); start each one cold by reading GOALS.md, this file, SCORECARD.md, BACKLOG.md, docs/SPRINT.md, and the last DIGEST.md entry.

---

## How a change is made

1. **Read the state before touching it.** `git pull`, read the relevant code, check the live URL. Most wrong fixes come from assuming instead of observing.
2. **`npm run check` before every commit.** Typecheck + unit tests + build-output check. Same command CI runs.
3. **Preview before production.** Deploy to preview, smoke test, then prod. Database migrations go to preview first, always.
4. **Production deploys only through CI.** The scheduled loop may build and deploy to `preview.rankworld.pages.dev` locally (use `npm run pages:build:preview` + `wrangler pages deploy --branch=preview`). It must **never** run a production deploy directly — prod goes through `.github/workflows/ci.yml` on push to `main`, which runs the full type-check → tests → Turnstile guard → preview smoke test → prod deploy chain. This applies even during the sprint.
5. **One commit per logical change.** Burke reads every diff; small commits can be read, reverted, and blamed one at a time.
6. **Standard tools only:** wrangler, npm, git, gh. No custom scripts that do what standard tools already do.
7. **A Reviewer that did not write the code checks every batch** against these rules, GOALS.md, and the team charters (docs/team/). Fix findings before shipping. What was caught goes in the digest.

---

## How each loop picks its work

1. **Fix anything broken first:** errors, failed tests, security alerts (`npm audit --audit-level=high`), cost spikes, user reports.
2. **Pick a focus lens by rotation**, weighting the weakest scorecard area more heavily. Read the last DIGEST.md entry to see which lens was last used. Rotation order:
   - UI and visual polish
   - UX flows and friction
   - Motion and delight
   - New features
   - Content (featured brackets, copy, genre curation)
   - SEO and discoverability
   - Performance (Core Web Vitals, bundle size)
   - Accessibility (WCAG 2.2 AA)
   - Security and abuse resistance
   - Bugs and code health
   - Data and stats
3. **Ship at least one measurable improvement** in the chosen lens, verified against SCORECARD.md.
4. **Log the lens and result in DIGEST.md** so the rotation is visible.

---

## Always do every loop (regardless of lens)

- Persona walk-through on preview AND production (mobile + desktop): Creator, Voter, Explorer. Log every friction point to BACKLOG.md.
- Exploratory QA: bad input, double taps, back button mid-bracket, refresh mid-bracket, slow network proxy (check bundle size), tiny screens (375px).
- Security sweep: `npm audit --audit-level=high`; `curl -sI https://preview.rankworld.pages.dev | grep -Ei "x-frame|content-security"`; verify any new API routes have rate limits + input validation; check Turnstile is active on create and vote.
- If a new high/critical npm vuln appears: fix if safe; list in digest if no upstream fix.

---

## Secrets and credentials

- **Never print a secret.** Values live in Keychain, GitHub secrets, and Worker secrets.
- **Scoped token policy:** once Burke saves `cloudflare-rankworld-token` to Keychain, use `security find-generic-password -s cloudflare-rankworld-token -w` for all CF API calls. Until then, wrangler CLI commands use the OAuth session implicitly (acceptable); do not read `~/.wrangler/config/default.toml` explicitly.
- **Least-privilege.** A token gets the smallest scope that does its job.
- **Remind every digest** until the scoped token is saved.

---

## User data

- Real user brackets (`owner_session != 'featured'`) are irreplaceable. No delete, truncate, or destructive migration without Burke saying yes to that specific action.
- Featured brackets (seeded data) may be updated or corrected without approval.

---

## No Vercel stack

**Nothing from the Vercel stack goes into this project** (Burke, 2026-12-19: "New rule for all my projects: no Vercel stack").

- **Banned:** `next` and `@next/*`, `vercel` and `@vercel/*`, `ai` and `@ai-sdk/*` (the Vercel AI SDK), `swr`, `turbo` and the rest of Turborepo, Geist fonts, v0 and its output, Vercel hosting and Vercel analytics. Also the packages that only exist to serve them: `eslint-config-next`, `styled-jsx`, `streamdown`, `@cloudflare/next-on-pages`, `@opennextjs/*`, `@cloudflare/ai-chat`, `workers-ai-provider`. The full list is in `scripts/no-vercel.mjs`.
- **Use instead:** Astro on Cloudflare Workers for a site. A Vite-based framework such as React Router, with Hono for the API, for an app. The Anthropic SDK or Cloudflare's `agents` for AI, but not its add-ons `@cloudflare/ai-chat` and `workers-ai-provider`, because both need `ai`.
- **CI enforces it.** `node scripts/no-vercel.mjs` runs on every pull request and fails if it finds any of this, even when another package brings it in. It can't recognise everything (code pasted from v0, for example), so the rule still counts where the check is silent. Run it before you push.
- **Exceptions** are what was here before the rule, listed in `scripts/no-vercel.exceptions.json`. They may only be removed, never added. When you remove a listed item, take it off the list in the same change, or the check fails.
- This project still runs on Next.js until it moves off it, after the sprint. Keep Next.js security updates coming; they pass the check.

---

## Cost

- Hard daily AI API spend cap: $2.00. Stop the loop if hit; note in digest.
- Hard loop cap: 3 runs/day.
- New recurring costs: human gate. Log in digest; don't start billing.
- Cloudflare target: near $0/month at current scale.

---

## Deciding and asking

- **Decide alone** anything inside the roadmap, technical choices, bug fixes, design execution, cleanups, docs. Log in DECISIONS.md with a one-line reason.
- **Ask Burke only for:** tokens/secrets, domain purchase, monetization, new recurring costs, deleting real user data, irreversible actions. Batch these in the digest. Do not stop the loop for a blocked item.
- **The digest is how Burke hears about it.** DIGEST.md, and the daily email from the digest Worker.

---

## DIGEST.md format

Each loop appends one entry:

```markdown
## [YYYY-MM-DD HH:MM Central] — Loop [N today] — Lens: [lens name]

### Needs Burke
- PENDING: Save scoped CF token to Keychain as `cloudflare-rankworld-token` ← until done, always listed
- [Any other human-gate items]

### Shipped
- [what changed, brief — e.g. "Added hover states on matchup cards (axe: still 0 violations)"]
- Scorecard: [metric] [old] → [new]

### Health
- Tests: [X passed / Y failed]
- Preview headers: [✓ CSP present / ✗ missing]
- API smoke (/api/brackets): [200 ✓ / failure]
- npm audit high/critical: [N (no upstream fix) / 0]

### Persona walk
- Creator: [friction found or "clean"]
- Voter: [friction found or "clean"]
- Explorer: [friction found or "clean"]

### QA / security
- [anything found, or "nothing new"]

### Backlog delta
- Added: [items]
- Closed: [items]

### Sprint exit criteria progress
Read docs/SPRINT.md, evaluate each criterion, and render:
`Sprint [████░░░░░░░░░░] N/8 — Day D/14 — 2026-12-15 to 2026-12-29`
List each criterion with ✅ Met / 🟡 Partial / 🔴 Not met and one line of evidence.
If all 8 are met, switch to MAINTENANCE MODE (see docs/SPRINT.md).

### Next loop
Focus: [next lens in rotation]
```

---

## Schema migration guard

Before any `ALTER TABLE`, `DROP`, or column removal:
1. Apply to preview; verify the app still works on preview
2. Document in DECISIONS.md with a rollback note
3. Apply to prod only after preview is verified

---

## Before calling anything "done"

- `npm run check` passed
- Deployed to preview; smoke test passed
- Reviewer (independent) checked the change
- SCORECARD.md updated
- DIGEST.md entry written
- DECISIONS.md updated for any non-obvious choices
