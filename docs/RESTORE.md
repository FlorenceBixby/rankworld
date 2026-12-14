# Restore Plan

## Backup strategy

**Method:** Nightly D1 export via `wrangler d1 export` to a private Cloudflare R2 bucket.
**Frequency:** Daily at 3:00 AM Central (08:00 UTC cron).
**Retention:** 30 days rolling.
**Status:** ⚠️ NOT YET WIRED — requires Cloudflare token + R2 bucket creation.

DECISION #14 (DEFAULTED): R2 for backup storage (free tier covers small D1 exports; no egress fees for Cloudflare-to-Cloudflare reads).

## Manual backup (now — before token is set up)

```bash
# Export the production D1 database to a local SQL file
CLOUDFLARE_API_TOKEN=$(security find-generic-password -s cloudflare-workers-token -w) \
  npx wrangler d1 export rankworld --output=backup-$(date +%Y%m%d).sql
```

## Restore procedure

```bash
# 1. Download backup from R2 (or use local file)
# 2. Create a new D1 database or restore to existing
CLOUDFLARE_API_TOKEN=$(security find-generic-password -s cloudflare-workers-token -w) \
  npx wrangler d1 execute rankworld --file=backup-YYYYMMDD.sql

# 3. Verify row counts
CLOUDFLARE_API_TOKEN=$(security find-generic-password -s cloudflare-workers-token -w) \
  npx wrangler d1 execute rankworld --command="SELECT COUNT(*) FROM brackets; SELECT COUNT(*) FROM sessions;"
```

## Restore drill (2026-12-14)

**Status:** Not yet rehearsed on production (no production DB exists yet — token pending).

**Local drill (completed):**
1. Applied `0001_init.sql` migration locally: ✅
2. Applied `0002_votes.sql` locally: ✅
3. Applied `0003_reports.sql` locally: ✅
4. Local D1 at `.wrangler/state/v3/d1/` — schema verified via wrangler CLI

**To rehearse on production:** Once token is available, run a full export → wipe → reimport cycle in a test D1 database, verify row counts match, document result here.

## Nightly backup Worker (planned)

```toml
# workers/backup/wrangler.toml
[triggers]
crons = ["0 8 * * *"]
```

```typescript
// workers/backup/index.ts
// 1. wrangler d1 export rankworld --output=backup.sql
// 2. Upload to R2 with key backup/YYYY-MM-DD.sql
// 3. Delete entries older than 30 days
```

This Worker will be built when the token is in place and R2 bucket is created.
