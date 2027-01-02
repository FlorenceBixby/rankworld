# Rankworld

Bracket tournaments for any list, no account needed. Live at rankworld.net: Next.js on Cloudflare Pages with a D1 database.

**This repository is public.** Anyone can read its files, branches, commits, pull requests and comments. Audits, security reviews, incident notes, unfixed security problems and anything private never go here. Report them to the Master session. Ordinary bugs go in BUGS.md.

## Who you work for

The Master session is Burke's only interface. Read the documents below, do the task, report back to it. Don't edit Burke's list. What needs him goes in your report and in the "Needs Burke" part of your DIGEST.md entry, nowhere else.

## Read first

- [docs/AGENT_RULES.md](docs/AGENT_RULES.md): how work is done. Binding.
- [docs/DECISIONS.md](docs/DECISIONS.md) and [DECISIONS.md](DECISIONS.md): what was decided, and why (both are in use)
- [docs/GOALS.md](docs/GOALS.md): what the site is for
- [docs/LOOP_INSTRUCTIONS.md](docs/LOOP_INSTRUCTIONS.md): proposing, merging, rollback

When needed: [docs/RESTORE.md](docs/RESTORE.md) (backups), [BACKLOG.md](BACKLOG.md), [BUGS.md](BUGS.md), [DIGEST.md](DIGEST.md) (the record of each run), team charters in [docs/team/](docs/team/).

## Checks

```bash
npm run check                  # typecheck and unit tests. Run before every commit.
node scripts/no-vercel.mjs     # run before you push
```

CI runs both, the no-Vercel self-test, and a check that no build output is committed.

## Merging

- Never push to main. Branch `loop/<date>-<name>`, open a pull request, wait for the checks.
- A separate reviewer, not the builder, sets the `independent-review` status on the exact head commit.
- The only way an agent merges on its own is `scripts/self-merge.mjs`, run from `origin/main` (command in LOOP_INSTRUCTIONS). Run it once per run: at most 1 merge per run and 3 a day. If it refuses, leave the pull request open, report the reason, and don't retry until that reason is gone.
- It never merges by itself: migrations, `app/api/`, session and human-check files, `middleware.ts`, `workers/`, `.github/`, package, build and config files, `AGENT_RULES.md`, `LOOP_INSTRUCTIONS.md`, the guard and release scripts, the no-Vercel check files, removed test lines, or changed lines that touch sign-in, cookies, sessions, email or destructive SQL. The full list is in the script.
- A merge to main publishes the site, documents included. A rolled-back release turns agent merges off until Burke turns them on again.

## Rules that are easy to break

- Develop and test against local databases (`--local`). Agents never write to the live database. CI doesn't apply migrations: a migration goes to the preview database first, then waits for Burke (AGENT_RULES, "Schema migration guard"). Real user brackets are never deleted, truncated or destructively migrated without Burke's yes to that specific action.
- Publishing happens only through CI from main. No hand deploys.
- No Vercel packages or services (AGENT_RULES, "No Vercel stack"). The only exceptions are listed in `scripts/no-vercel.exceptions.json`; that list may only shrink.
- No routine emails: no digest, progress or "needs you" mail. Don't deploy `workers/digest`.
- Never print or commit a secret.
- Clean up what you made: worktrees, temp folders, test copies, downloaded files and local servers.
