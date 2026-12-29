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
- `e2e/` plays the site in a real browser, phone and desktop size:

```bash
npm run pages:build:preview
npx playwright install chromium   # once
npx playwright test -c e2e
```

Most browser tests use a local copy of the built site. The two that press **Create bracket** can't: on the built page that
button waits for the human check, which the tests leave alone. They bundle the create page's own source instead, with
stand-ins for the human check, the link and the router (`e2e/create-form.ts`), and send the bracket to the local site.
So nothing here covers:

- the real human check, or whether the site accepts its answer (the page is only checked to send the answer along);
- how the create page looks in those two tests: they load no layout and no CSS;
- `next/link` and the router's own navigation from the create page after a save;
- the create page's last step in the production bundle.

For another build of the site:

- change `routes` in `src/__tests__/flows/site.ts`;
- change `CREATE_PAGE` in `e2e/create-form.ts`, and `STAND_INS` with it: a React Router page brings in its link and router from
  `react-router`, and the human check perhaps from another path, so each needs its own stand-in;
- set `FLOW_URL` to its local address, with a new database that has the migrations and then `e2e/seed.sql`.

Both sets stay on this computer.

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
