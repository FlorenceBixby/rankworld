# Rankworld

**Rank anything. Settle everything.**

Bracket tournaments for any list. No account required. Create, share, and play through 8–64 item tournaments.

## Stack

- **Next.js 15** (App Router, edge runtime)
- **Cloudflare Pages** — hosting
- **Cloudflare D1** — SQLite-compatible serverless database
- **Framer Motion** — animations
- Anonymous session auth (HttpOnly cookie, 90-day TTL)

## Dev setup

```bash
npm install
npm run dev
```

The app will run at `http://localhost:3000`. Local D1 is served via Wrangler's miniflare — no Cloudflare account needed to develop.

**First run:** apply the DB migration:

```bash
npx wrangler d1 execute rankworld --local --file=migrations/0001_init.sql
```

## Flow tests

Two sets of tests play the site from start to finish, the way a visitor does:

- `src/__tests__/flows.test.ts` plays the API against a real local database. It runs with `npm test`.
- `e2e/` plays a bracket in a real browser, phone and desktop size, against a local copy of the site:

```bash
npm run pages:build:preview
npx playwright install chromium   # once
npx playwright test -c e2e
```

Neither depends on how the site is built. For another build of it, change `routes` in `src/__tests__/flows/site.ts`
and `CREATE_PAGE` in `e2e/create-form.ts`, and set `FLOW_URL` to its local address for the browser. Both stay on this computer.

## Deploy to Cloudflare Pages

You need a Cloudflare API token with Workers:Edit scope.

```bash
# Save to Keychain
security add-generic-password -a rankworld-worker -s cloudflare-workers-token -w <token>

# Create the D1 database
npx wrangler d1 create rankworld

# Update wrangler.toml with the returned database_id

# Apply migration to production
npx wrangler d1 execute rankworld --file=migrations/0001_init.sql

# Publishing: open a pull request. CI publishes main once its checks pass; no hand deploys.
```

## CI

GitHub Actions runs `tsc --noEmit` and `next build` on every push to `main`.

## Cost

Target: **~$5/month**. D1 free tier handles 1M brackets easily. Cloudflare Pages free tier covers traffic. No AI features, no recurring external costs.

## Decisions

Architectural choices live in [DECISIONS.md](DECISIONS.md). Each is logged as it was made, with reasoning.
