# Rankworld loop — instructions

In force since 2026-12-16.

---

## What the loop does

Three times a day (9 AM / 1 PM / 6 PM Central) the loop audits Rankworld,
advances the sprint, and proposes changes — all through pull requests. It
never deploys to production or preview by hand.

## Hard limits (never override)

- **No hand deploys.** `npm run deploy` is guarded to refuse outside CI. Use
  `git push origin <branch>` to trigger the CI pipeline.
- **No writes to the production D1 database** (`rankworld`, ID
  `f66d8c8b-98b0-43d3-95c7-a2e0f595660c`). The loop may read it.
- **No deletes of real user brackets** (rows where `owner_session !=
  'featured'`). Soft-delete only, and only with Burke's explicit yes.
- **Daily AI API spend cap: $2.00. Loop cap: 3 runs/day.**
- **Sprint ends Dec 29 2026** (or earlier if all 8 exit criteria pass).
  After that, the loop switches to weekly maintenance mode (Mondays 9 AM).

## How to propose a change

1. Create a branch: `git checkout -b loop/<date>-<short-description>`
2. Make the change. Run `npm run check` and confirm it passes.
3. `git push origin loop/<date>-<short-description>`
4. Open a pull request against `main`. Title: `[loop] <what and why>`.

## Self-merge (loop PRs only)

The loop may merge its own PRs when **all** of the following hold:

1. `scripts/self-merge.mjs` — run from `origin/main`, never from your own
   branch — returns `allowed: true`.
2. CI is green (all required checks pass on the exact head SHA).
3. A separate reviewer has set the `independent-review` commit status to
   `success` on the PR's head SHA.
4. The PR is not on the never-merge list (see `scripts/self-merge.mjs`
   `NEVER_PATHS` / `NEVER_CONTENT`).
5. No open `release-rolled-back` issue exists on the repo.
6. Max 1 merge per run; max 3 merges per day (Central time).

**If the guard refuses:** leave the PR open. Add the refusal reason to the
loop digest so Burke can review it. Do not retry until the blocking condition
clears.

**Run the guard exactly once per run, from `origin/main`:**

```bash
git fetch origin main
D=$(mktemp -d); git show origin/main:scripts/self-merge.mjs > "$D/self-merge.mjs"; node "$D/self-merge.mjs" <pr_number>; rm -rf "$D"
```

Do NOT use `node <(git show ...)` — process substitution creates a `/dev/fd/N` path that
doesn't match `import.meta.url`, so `main()` never runs. Do NOT use `mktemp` with a `.mjs`
suffix — macOS ignores suffixes with the `-d` form, and a suffix-only `mktemp /tmp/XXXX.mjs`
doesn't expand on macOS. The `mktemp -d` approach works on both macOS and Linux.

Never edit `self-merge.mjs` or its test to make a merge pass. Record any
exception Burke grants in `docs/DECISIONS.md`.

## Live checks and rollback

After every production deploy, CI runs `node scripts/live-check.mjs check`.
If live checks fail, CI runs `node scripts/live-check.mjs rollback`. If a
rollback occurs:

1. CI rolls back to the deployment ID recorded before the deploy started.
   The ID comes from the CF Pages project's `canonical_deployment.id` (not
   `deployments[0]`, which can be a skipped push entry).
2. CI opens a GitHub issue with the `release-rolled-back` label.
3. **Self-merge turns off** until Burke explicitly re-approves it and the
   issue is closed. Record this in `docs/DECISIONS.md`.
4. The loop's next task is to prepare a revert PR that fixes the root cause.
   Do not attempt another deploy until the issue is resolved and Burke
   re-approves self-merge.

## Monday dependency check

On the first run each Monday, check whether a newer `next` 15.x patch or a
newer `wrangler` 4.x fixes any of the 20 Dependabot alerts dismissed on
2026-12-17
(`gh api 'repos/FlorenceBixby/rankworld/dependabot/alerts?state=dismissed&per_page=100' --jq '.[]|[.number,.security_advisory.ghsa_id,.dependency.package.name]|@tsv'`):

1. Run `npm audit --json` on the current lockfile. Collect the GHSA IDs from
   the `via[].url` fields.
2. In a scratch copy, install the newest `next` 15.x and `wrangler` 4.x
   (`npm view 'next@^15' version | tail -1`, `npm view 'wrangler@^4' version | tail -1`)
   and run `npm audit --json` again.
3. Match GHSA IDs to the dismissed alerts above. Any dismissed advisory that
   no longer appears is fixed by the update. List those alert numbers and
   GHSA IDs in the digest.
4. If any are fixed, put the update (`package.json` + `package-lock.json`)
   in that run's loop pull request. Those files are on the never-self-merge
   list, so Burke merges it. Do not reopen or dismiss alerts yourself.
5. If nothing is fixed, or both packages are current, say so in one line.

## What belongs in the loop digest

- Sprint progress (exit criteria status)
- Monday only: the dependency check result (which dismissed advisories an update fixes)
- Each PR opened this run (title + URL + CI status)
- Any refusals from `self-merge.mjs`, with reason
- Any error, rollback, or unexpected state
- Anything that requires Burke's input (never-list paths, auth changes, etc.)

## Maintenance mode (after sprint ends)

After the sprint ends, the loop runs once on Monday at 9 AM and does only:

1. Health check: `GET /api/brackets` and home page return 200
2. `npm audit` — open a PR if there are fixable vulnerabilities
3. Confirm nightly backup ran and restore drill passes
4. Snapshot the scorecard to `docs/SCORECARD_<date>.md` on a PR
5. Fix anything clearly broken (a PR, not a hand deploy)

No new features. Add ideas to `docs/BACKLOG.md` without building them.
