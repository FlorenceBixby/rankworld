# Rankworld

**Rank anything. Settle everything.**

Bracket tournaments for any list. No account required. Create, share, and play through 8–64 item tournaments.

## Stack

- **Next.js 15** (App Router, edge runtime)
- **Cloudflare Pages** — hosting
- **Cloudflare D1** — SQLite-compatible serverless database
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
npx playwright install chromium webkit   # once
npx playwright test -c e2e
```

GitHub runs all the browser tests on every pull request, in eight parts side by side (`.github/workflows/browser-tests.yml`);
the check named **Browser tests** passes only when every part does, and a pull request can't be merged without it.
To run one part here, build first and add that part's `tests:` line from the workflow, such as `npx playwright test -c e2e twice.e2e.ts --project="phone, steady" -g "every tap|Enter pressed"`.
A new test file or project has to go into a part: `npm test` fails until it does.

Most browser tests use a local copy of the built site. The two that press **Create bracket** can't: on the built page that
button waits for the human check, which the tests leave alone. They bundle the create page's own source instead, with
stand-ins for the human check, the link and the router (`e2e/create-form.ts`), and send the bracket to the local site.
So nothing here covers:

- the real human check: the API tests answer for it (yes, no, an error, or nothing at all), the browser tests run without
  it, and neither uses its real keys, so whether it accepts what the site sends is not tested;
- the address headers Cloudflare adds: the API tests set them, so whether they arrive that way is not tested;
- the real D1: both sets use a local database;
- cookies given out by the site as it was before, when another build takes over: visitors must keep their picks;
- `/api/session`;
- redirects, apart from `/browse/` to `/browse` (`www` and the `pages.dev` address go to the main one);
- `noindex` on previews and unknown pages, the sitemap and `robots.txt`;
- the titles, descriptions, share tags and structured data of any page but a bracket's, and how other sites show them;
- security headers on pictures, scripts and styles;
- how anything looks: compare two builds with `scripts/baseline.mjs`, which also writes down headers, titles and redirects;
- the crowd panel in the browser (its numbers are tested through the API) and the category filter;
- the create page's layout, CSS, `next/link` and router after a save, and its last step in the production bundle;
- the page a browser keeps whole in memory for Back and Forward, which Playwright turns off;
- a real share sheet or clipboard: stand-ins write down what they are given;
- what a screen reader says: only focus, names and words on the page are checked;
- the 20-second limit on a save without an answer, in the browser (it has unit tests);
- Safari itself, and Firefox. Only the double-tap flows (`e2e/twice.e2e.ts`) also run in WebKit, Safari's engine, at phone size.

For another build of the site:

- change `routes` in `src/__tests__/flows/site.ts`;
- change `CREATE_PAGE` in `e2e/create-form.ts`, and `STAND_INS` with it: a React Router page brings in its link and router from
  `react-router`, and the human check perhaps from another path, so each needs its own stand-in;
- change `changeChampion` in `e2e/play.e2e.ts`: it asks Next.js's router to fetch the page's bracket again;
- set `FLOW_URL` to its local address, with a new database that has the migrations and then `e2e/seed.sql`.

**Never point these tests at a local server that is bound to a remote database** (`wrangler dev --remote`, or a binding with
`remote = true`). They create brackets, make picks and send reports, and a local address doesn't show where those end up.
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
