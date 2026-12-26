# Sprint — Dec 15 – Dec 29, 2026

**14-day sprint.** Ends at the earlier of 2026-12-29 or when all 8 exit criteria pass.
After sprint end: maintenance mode (weekly Monday 9 AM — health check, security/deps, backup, scorecard snapshot, fix broken things; no new features).

---

## Exit Criteria

| # | Criterion | Status |
|---|-----------|--------|
| 1 | All 4 personas complete core tasks on mobile with no dead ends or confusion points | 🟡 Partial (3 scripted personas pass on preview incl. accepted votes; no 4th persona; champion screen now has next steps, in PR #45; voting fix live on rankworld.net since 2026-12-16) |
| 2 | Lighthouse mobile 90+ on performance, accessibility, best practices, SEO — every key page | 🔴 Not met (homepage LCP 0.55s on preview; /create script load 147→110 KB in PR #45; Lighthouse not run) |
| 3 | axe: 0 violations; full keyboard flow works on all core flows | 🟡 Partial (preview: axe WCAG 2.2 AA 0 violations on /, /browse, a bracket page, all 3 create steps; create + 8-team vote completed keyboard-only; 2026-12-24: axe 0 violations and no page overflow at 375, 768 and 1280px on the first screen of /, /browse, /create and an 8-team bracket; larger brackets not walked). Later the same day, on a local build of PR #45: create steps, 16 and 64-team brackets and champion screen clean at all three widths, keyboard-only picks; a 65px sideways scroll on Add your items fixed in PR #45) |
| 4 | Security: 0 high/critical vulns; headers grade A; Turnstile + rate limits + moderation verified | 🟡 Partial (headers ✅, 10 vulns remain w/ no upstream fix) |
| 5 | SEO: slug URLs, sitemap.xml, structured data, OG images on every bracket | 🟡 Partial (sitemap ✅, JSON-LD ✅, canonical ✅; in PR #45: one shared preview image on every page, bracket pages included; slug addresses for bracket titles with Latin letters or digits, also in PR #45; per-bracket images missing) |
| 6 | 10+ featured brackets; genre hubs; crowd stats (champion %, head-to-head) live | 🟡 Partial (6 brackets live; 4 more ready on preview, in PR #45 as migration 0005, not applied to production; category filters on Browse, in PR #45; no stats yet) |
| 7 | Nightly D1 backup running; restore rehearsed and documented in RESTORE.md | 🟡 Partial (backup Worker deployed 2026-12-23, rehearsal passed, RESTORE.md written; a nightly run and a restore from its file are not yet confirmed) |
| 8 | PRODUCTION_CHECKLIST.md score ≥ 90% | 🔴 Not met |

**Progress: 0/8 criteria fully met** (6 partial)

---

## Progress Bar (updated each loop)

```
Sprint [░░░░░░░░░░░░░░] 0/8 — Day 12/14 — 2026-12-26
```

---

## Maintenance Mode (after sprint ends)

Schedule changes to: **Mondays at 9:00 AM Central** (`0 9 * * 1`)

Each maintenance run:
1. `git pull` + `npm run check`
2. `npm audit` — fix safe upgrades; list unfixable
3. Verify security headers and Turnstile on live URL
4. Check backup ran (query rankworld-preview for recent backup log or R2 object)
5. Scorecard snapshot — update SCORECARD.md
6. Fix anything broken
7. DIGEST.md entry with brief health summary
8. Keep BACKLOG.md growing with ideas — do not build from it
9. New features only when Burke explicitly asks

Send a final sprint report when switching modes (before/after screenshots, scorecard before/after, top 10 ideas for later).
