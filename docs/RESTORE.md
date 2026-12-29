# Restore Plan

Three layers, smallest tool first. The database is D1 `rankworld` (id `f66d8c8b-98b0-43d3-95c7-a2e0f595660c`).

| Layer | What it covers | How far back | Use it when |
|---|---|---|---|
| 1. D1 Time Travel | Whole database, to the minute | 7 days on the Workers Free plan, 30 days on Paid (built in to D1, nothing to run) | A bad change or delete you notice quickly |
| 2. Nightly SQL backup | Whole database as a SQL file in R2 bucket `rankworld-backups` (private) | 30 days, newest 7 always kept | Time Travel not enough, or you want a copy outside the database |
| 3. Hand copy | `wrangler d1 export` to a local file | Whenever you run it | Before any risky manual work |

Deleting real user data needs Burke's yes every time; restores that overwrite live data do too.

## 1. D1 Time Travel (smallest tool)

```bash
# Where is the database now? (also proves Time Travel is on; checked 2026-12-23)
CLOUDFLARE_API_TOKEN=$(security find-generic-password -a burke -s cf-claude-write -w) \
  npx wrangler d1 time-travel info rankworld

# Rewind to a moment (UTC) or to a bookmark from `info`. This rewinds the live database.
CLOUDFLARE_API_TOKEN=$(security find-generic-password -a burke -s cf-claude-write -w) \
  npx wrangler d1 time-travel restore rankworld --timestamp=2026-12-23T14:00:00Z
```

Restoring returns a bookmark for the state just before the rewind, so a rewind can itself be undone.

## 2. Nightly backup

**What runs:** Worker `rankworld-backup` (`workers/backup`), cron `0 8 * * *` UTC (3 AM Central in winter, 2 AM in summer). It reads the database through its D1 binding (no API token is stored), writes `backup/YYYY-MM-DD.sql` to R2, checks the stored size, and only then deletes backups older than 30 days (the newest 7 are never deleted). It then writes `status.json` in the bucket: last success time, file name, size, SHA-256, row count per table. If anything fails it records the error in `status.json` and the run fails, so it shows as an error in the Cloudflare dashboard (Workers → rankworld-backup → Logs). It sends no email.
It deploys through `.github/workflows/backup-worker.yml` on pushes to main that touch `workers/backup/`.

**Is it healthy?** A good backup is one with `"ok": true` and a `lastSuccessAt` less than 26 hours old:

```bash
CLOUDFLARE_API_TOKEN=$(security find-generic-password -a burke -s cf-claude-write -w) \
  npx wrangler r2 object get rankworld-backups/status.json --remote --pipe
```

**Restore into a NEW database (does not touch live data):**

```bash
export CLOUDFLARE_API_TOKEN=$(security find-generic-password -a burke -s cf-claude-write -w)
# 1. Download the day you want
npx wrangler r2 object get rankworld-backups/backup/2026-12-23.sql --remote --file=restore.sql
# 2. Make an empty database and load the file into it
npx wrangler d1 create rankworld-restore-test
npx wrangler d1 execute rankworld-restore-test --remote --file=restore.sql
# 3. Compare row counts with the counts in status.json (or the last line of restore.sql)
for t in brackets sessions votes reports; do
  npx wrangler d1 execute rankworld-restore-test --remote --command "SELECT '$t' AS t, COUNT(*) AS n FROM $t"
done
# 4. To go live: point the `DB` binding at the new database in the Pages project, or load the file into a
#    wiped live database. Either overwrites live data: needs Burke's yes. Delete the test database when done.
```

The file is plain SQL: CREATE TABLE, one INSERT per row, then indexes. Newlines in text are written as `char(10)` so every statement is one line. It contains session tokens, so keep downloaded copies out of git and delete them after use.

## Restore rehearsal: 2026-12-23 (passed)

Done against real data, with no new cloud resources:
1. Took a read-only snapshot of production (`wrangler d1 export --remote`).
2. Ran the Worker's own dump code over the snapshot.
3. Loaded the dump into an empty LOCAL D1 (`wrangler d1 execute --local`).
4. Compared with production.

| Table | Production | Restored |
|---|---|---|
| brackets | 6 | 6 |
| sessions | 1 | 1 |
| votes | 1 | 1 |
| reports | 0 | 0 |

Also equal: total bracket data length (10038), distinct share tokens (6) and title length (176). `d1_migrations` came across too (3 rows). The unit tests (`src/__tests__/backup.test.ts`) repeat the round trip on a real SQLite with quotes, newlines, emoji, SQL-looking text, blobs and 2,500 rows.

Time Travel restore has not been exercised on production; `info` was checked, `restore` was not run, because it rewinds live data.

## Restore rehearsal: 2026-12-29, from a nightly file (passed)

The file the deployed Worker wrote on 2026-12-29 was downloaded, loaded into an empty LOCAL database and compared with production. About 1 minute in all; the download and the load took a few seconds each. Its SHA-256 matched `status.json`. Row counts matched (brackets 10, sessions 1, votes 1, reports 0, `d1_migrations` 3), and one bracket's picks read back correctly. The steps for a new remote database were not run.

Wrong or missing in the steps under "2. Nightly backup":

- Step 1 names an old day. Use the `key` in `status.json`, and check the file's SHA-256 against `sha256` there (`shasum -a 256 restore.sql`).
- Download to a folder outside the repo: the file contains session tokens. Delete it when done.
- There are no steps for a local database. In an empty folder, write a `wrangler.toml` with `name`, `compatibility_date` and one `[[d1_databases]]` entry (`binding = "DB"`, any `database_name`, `database_id` all zeros). There, run `wrangler d1 execute <database_name> --local --file=<path to the file>`.
- Step 3 leaves out `d1_migrations`.
- `d1_migrations` lists 0001 to 0003 only, though the featured brackets from 0004 and 0005 are in the data. Don't run `wrangler d1 migrations apply` on a restored copy.

## 3. Hand copy before risky work

```bash
CLOUDFLARE_API_TOKEN=$(security find-generic-password -a burke -s cf-claude-write -w) \
  npx wrangler d1 export rankworld --remote --output="$HOME/rankworld-backup-$(date +%Y%m%d).sql"
```

Never commit these files.

## Limits to know

- The dump reads the whole database in memory; it stops with a clear error above 30 MB. Today the database is about 0.1 MB. At that size, switch to the D1 export API.
- Backups are in the same Cloudflare account as the database. They protect against bad data and mistakes, not against losing the account.
- Nothing alerts Burke when a backup fails (no emails). The options are in the pull request description.
