# PRODUCTION_CHECKLIST score — Rankworld 2026-12-14

Scored by the agent that built it. "Done" = verified running, not just code that exists.

## Section scores

| Section | Done | Total | % | Notes |
|---------|------|-------|---|-------|
| 0. Before touching anything | 4 | 6 | 67% | Missing: BUGS.md not created; AGENT_RULES.md not written |
| 1. Every commit is checked | 4 | 7 | 57% | typecheck+tests in CI ✅; no end-to-end flow tests; no bad-input 4xx test coverage; no guard tests per bug class |
| 2. Nothing reaches users unchecked | 1 | 8 | 13% | CI pipeline exists; no preview environment; no live QA checks; no rollback; deploy not wired (token blocked) |
| 3. The data can be got back | 2 | 9 | 22% | RESTORE.md written; local migrations applied; no production backup running; no restore rehearsal on prod |
| 4. Secrets and access | 2 | 4 | 50% | No secrets in repo ✅; token is scoped ✅; no written secret list; rotation not done |
| 5. Sign-in and security | 4 | 9 | 44% | Session cookies HttpOnly/Secure/SameSite ✅; security headers ✅; no CSRF check; no request origin check; CSP not set |
| 6. Cost | 1 | 6 | 17% | In-process rate limit ✅; no daily cap logged; no cost reporting |
| 7. Knowing when it is broken | 2 | 6 | 33% | Digest sends "all clear" vs "needs you" ✅; digest reports to owner ✅; no error storage; no daily QA run |
| 8. AI in product | N/A | N/A | — | No AI in product |
| 9. Docs | 2 | 4 | 50% | README ✅; DESIGN.md ✅; no CONTRIBUTING; local run untested from clean clone |
| 10. AI agent working rules | 4 | 7 | 57% | Charter ✅; decisions log ✅; digest ✅; reviewer launched; no written verification of "done"; several multi-file commits |

## Overall: **26/66 = 39%**

## Blockers to any real user traffic

1. **Deploy**: not wired — needs `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` as GitHub secrets
2. **D1 production database**: not created (needs token)
3. **Turnstile**: not wired (needs site key from dashboard)
4. **Preview environment**: not created

## What's genuinely solid

- Bracket logic fully tested (18/18, real bug caught by tests)
- Vote deduplication enforced at DB level
- Moderation blocks slurs/URLs on create
- Report system with auto-hide
- Digest Worker with correct subject logic
- Security headers on all routes
- Session cookies correctly set
- Input validation with size limits on all API routes
- Mobile-responsive layout

## Digest line

Score: 39% (26/66). Blockers: deploy token, D1 prod DB, Turnstile, preview env. Code quality: solid. Tests: 18/18.
