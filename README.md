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

**First run:** apply all the DB migrations to your new local database:

```bash
npx wrangler d1 migrations apply rankworld --local
```

## Deploy to Cloudflare Pages

Open a pull request. CI publishes main once its checks pass. No hand deploys.

CI does not apply database migrations. Any change to the live database needs Burke's yes, and a migration follows the schema migration guard in [docs/AGENT_RULES.md](docs/AGENT_RULES.md).

## CI

GitHub Actions checks every pull request: typecheck, unit tests, the no-Vercel check, and that no build output is committed. A push to `main` then builds a preview, tests it, publishes, checks the live site, and rolls back if that fails.

## Cost

Target: **~$5/month**. D1 free tier handles 1M brackets easily. Cloudflare Pages free tier covers traffic. No AI features, no recurring external costs.

## Decisions

Architectural choices live in [DECISIONS.md](DECISIONS.md). Each is logged as it was made, with reasoning.
