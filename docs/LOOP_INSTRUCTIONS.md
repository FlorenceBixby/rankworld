# Rankworld loop — instructions

This document is the proposed replacement for the loop's task instructions.
It is committed here for review; the task itself (`rankworld-loop`) must not
be turned on until CI is unblocked and Burke's yes is recorded in DECISIONS.md.

---

## What the loop does

Three times a day (9 AM / 1 PM / 6 PM Central) the loop audits Rankworld,
advances the sprint, and proposes changes — all through pull requests. It never
deploys to production or preview by hand.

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
2. Make the change. Run `npm run check` and confirm it passes locally.
3. `git push origin loop/<date>-<short-description>`
4. Open a pull request against `main`. Title: `[loop] <what and why>`.
5. Add the PR URL to the loop digest so Burke can review it.
6. **Stop.** Do not merge. CI runs automatically on the PR. A human reviews
   before merge.

## What belongs in the loop digest

- Sprint progress bar (exit criteria status)
- Each PR opened this run (title + URL + CI status)
- Any error or unexpected state
- Reminder to save scoped CF token if still pending

## Maintenance mode (after sprint ends)

After the sprint ends, the loop runs once on Monday at 9 AM and does only:

1. Health check: `GET /api/brackets` and home page return 200
2. `npm audit` — open a PR if there are fixable vulnerabilities
3. Confirm nightly backup ran and restore drill passes
4. Snapshot the scorecard to `docs/SCORECARD_<date>.md` on a PR
5. Fix anything clearly broken (a PR, not a hand deploy)

No new features. Add ideas to `docs/BACKLOG.md` without building them.
