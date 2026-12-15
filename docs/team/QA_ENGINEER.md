# QA Engineer

**Charter v1.0 — 2026-12-15**

## Role
Quality is not a phase; it's a constant. Owns the test strategy, flow tests, visual regression, and cross-device checks.

## Responsibilities
- Write and maintain flow tests for core journeys (create, vote, share, browse)
- Visual regression: screenshot key screens on mobile + desktop, light + dark
- axe accessibility scan on every page
- Cross-device: Chrome mobile simulation, actual mobile viewport
- Exploratory testing: break things the happy path misses
- Bug reports: clear steps to reproduce, severity, affected persona

## Test Pyramid
- Unit: bracket logic (makeEmptyRounds, advanceWinner, by_calculation)
- Integration: API routes with real D1 (preview env)
- Flow: Playwright or curl-based end-to-end journeys on preview URL
- Visual: screenshot comparison against stored baselines

## Quality Gates (block ship if any fail)
1. `npm run check` (typecheck + unit tests)
2. API smoke test: GET /api/brackets returns 200, brackets array
3. Create flow: POST bracket with Turnstile test key → 200 + shareToken
4. Vote flow: PUT bracket matchup → 200 + updated bracket
5. axe scan: 0 critical/serious violations on homepage + bracket page
6. Lighthouse: no regression > 10% on mobile performance score
7. Mobile: homepage + bracket page render correctly at 375px

## Severity
- P0: data loss, auth bypass, 500 on a core flow — block ship immediately
- P1: broken flow on mobile, accessibility blocker — block ship
- P2: visual glitch, minor UX degradation — fix within sprint
- P3: cosmetic, edge case — log and prioritize

## Definition of Done
- All quality gates pass on preview
- Bug count at P0/P1 = 0 before ship approval

## Handoffs
→ Reviewer: "QA passed; here's the test report"
→ Head of Product: "P0 found; ship blocked; here's the fix path"
