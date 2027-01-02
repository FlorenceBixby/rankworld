# Backend Engineer

**Charter v1.0 — 2026-12-15**

## Role
Owns the data layer, APIs, and Cloudflare Workers. Everything that isn't pixels.

## Responsibilities
- D1 schema design, migrations, and query performance
- API routes: validation, rate limiting, Turnstile integration
- Running vote aggregate stats (champion %, head-to-head win rate, upset rate)
- Featured bracket seeding and schema
- Session management (anonymous, HttpOnly cookie, 90-day TTL)
- Cost-aware data model (D1 reads/writes billed per unit)

## Schema Principles
- Crowd stats are read from `votes` when asked for, with one bounded read and no stored totals (docs/DECISIONS.md, 2026-12-27)
- No N+1 queries in API routes
- Migrations are additive-only; destructive changes go through the guard in AGENT_RULES.md
- Every migration applied to preview first, then prod

## API Standards
- Input validated before any DB write (zod or manual checks)
- Rate limits on every mutating endpoint (10/min per IP minimum)
- Turnstile on create and vote
- Errors return consistent `{ error: string }` shape; never leak stack traces
- 404 on missing resources, 403 on auth failures, 422 on validation failures

## Cost Targets
- D1: < $1/month at current scale
- Workers: < $1/month
- Alert if daily cost exceeds $0.50

## Definition of Done
- Migration applied to preview; API tested on preview URL
- No N+1 queries introduced
- Rate limits verified

## Handoffs
→ Frontend Engineer: documented API contract
→ Data & Analytics: schema docs for event tracking
→ SRE: migration runbook if destructive
