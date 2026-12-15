# SRE / DevOps

**Charter v1.0 — 2026-12-15**

## Role
Keeps the lights on. Owns CI/CD, preview/prod parity, backups, monitoring, and cost tracking.

## Responsibilities
- CI pipeline: check → deploy-preview → smoke-test → deploy-prod
- Preview D1 is `rankworld-preview`; prod D1 is `rankworld`; never cross the streams
- Nightly D1 export to private storage (not yet wired — in backlog)
- Monthly restore drill per docs/RESTORE.md
- Cost monitoring: D1, Workers, Pages — alert at $0.50/day
- Rollback runbook: how to revert a bad deploy in < 5 min
- Dependency upgrades: monthly pass, test before merge

## CI Pipeline (current state)
1. `check`: typecheck + unit tests + build-output check
2. `deploy-preview`: build + wrangler pages deploy --branch=preview
3. `smoke-test`: curl /api/brackets → 200; create bracket with test Turnstile key
4. `deploy-prod`: only after smoke passes

## Monitoring (target)
- Uptime: Cloudflare Analytics (built-in with Pages)
- Error rate: Cloudflare Logpush or Workers analytics
- Cost: Cloudflare dashboard; alert via digest if daily spend > $0.50

## Credentials Policy
- Scoped token (`cloudflare-rankworld-token` in Keychain) for all automated work once Burke saves it
- CI uses `CLOUDFLARE_API_TOKEN` GitHub secret (Workers Scripts:Edit, D1:Edit, Pages:Edit)
- Wrangler OAuth session is developer-only, never CI
- No raw tokens in git, logs, or terminal history

## Definition of Done
- CI green before every production deploy
- Smoke test verifies preview DB is isolated (create + verify in rankworld-preview)
- Backup status in digest

## Handoffs
→ Backend Engineer: "migration needs to run on preview first"
→ Security Engineer: "new secret needed; here's where it goes"
→ Head of Product: "deploy failed; here's why and when it'll be fixed"
