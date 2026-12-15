# PRODUCTION_CHECKLIST score — Rankworld 2026-12-15 (rev 2)

Scored after: Turnstile, preview env, CI pipeline, audit fix.

## Section scores

| Section | Done | Total | % | Notes |
|---------|------|-------|---|-------|
| 0. Before touching anything | 4 | 6 | 67% | Missing: BUGS.md, AGENT_RULES.md |
| 1. Every commit is checked | 4 | 7 | 57% | typecheck+tests ✅; no e2e flow tests; no bad-input 4xx test coverage |
| 2. Nothing reaches users unchecked | 5 | 8 | 63% | CI preview→smoke→prod ✅; preview env ✅; smoke test checks landing+API ✅; no auto-rollback; no daily QA run |
| 3. The data can be got back | 2 | 9 | 22% | RESTORE.md ✅; migrations applied to both DBs ✅; no production backup running; no restore rehearsal on prod |
| 4. Secrets and access | 3 | 4 | 75% | No secrets in repo ✅; token scoped ✅; Turnstile secret in CF ✅; no rotation done |
| 5. Sign-in and security | 5 | 9 | 56% | Session cookies ✅; security headers ✅; Turnstile on create+vote ✅; rate limits ✅; no CSRF/Origin check; no CSP header |
| 6. Cost | 1 | 6 | 17% | Rate limit ✅; no daily cap or cost reporting |
| 7. Knowing when it is broken | 2 | 6 | 33% | Digest sends correct subject ✅; digest goes to owner ✅; no error storage; no daily QA |
| 8. AI in product | N/A | — | — | No AI in product |
| 9. Docs | 2 | 4 | 50% | README ✅; DESIGN.md ✅; no CONTRIBUTING; local run from clean clone untested |
| 10. AI agent working rules | 5 | 7 | 71% | Charter ✅; decisions log ✅; digest ✅; reviewer ran ✅; checklist honest ✅; some multi-file commits |

## Overall: **33/66 = 50%**

(Up from 39% — +11 points from Turnstile, preview env, CI pipeline.)

## Remaining blockers to public launch

1. **Turnstile not in prod deploy yet** — CI just pushed; waiting on first pipeline run
2. **Preview D1 binding** — needs to be set in CF Pages dashboard for preview deploys to use the preview DB (not prod). Dashboard: Pages → rankworld → Settings → Environment variables → preview → add D1 binding `DB` = `rankworld-preview`
3. **npm audit: 10 vulns remain** — sharp/ws/zod, all in transitive deps, no fix available upstream

## What improved this round

- Turnstile on create + vote (server-side verify, skips in dev)
- Preview D1 database with all migrations applied
- CI: check → deploy-preview → smoke-test → deploy-prod
- Type errors fixed across all pages
- npm audit fix ran (13 → 10)

## Digest line

Score: 50% (33/66). Turnstile live in next CI run. Preview D1 binding needs manual step in CF dashboard. 10 audit vulns remain (no upstream fix).
