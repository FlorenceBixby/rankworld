# Sprint — Dec 15 – Dec 29, 2026

**14-day sprint.** Ends at the earlier of 2026-12-29 or when all 8 exit criteria pass.
After sprint end: maintenance mode (weekly Monday 9 AM — health check, security/deps, backup, scorecard snapshot, fix broken things; no new features).

---

## Exit Criteria

| # | Criterion | Status |
|---|-----------|--------|
| 1 | All 4 personas complete core tasks on mobile with no dead ends or confusion points | ⚪ Not measured (3 scripted personas, no 4th; not run for the final report; no real phone) |
| 2 | Lighthouse mobile 90+ on performance, accessibility, best practices, SEO — every key page | ✅ Met (Lighthouse mobile on 5 live pages, median of 3 runs, lowest 91) |
| 3 | axe: 0 violations; full keyboard flow works on all core flows | 🔴 Not met (0 violations on 14 live pages; 1 in an error state; keyboard picking not re-run live) |
| 4 | Security: 0 high/critical vulns; headers grade A; Turnstile + rate limits + moderation verified | 🔴 Not met (checked 2026-12-29) |
| 5 | SEO: slug URLs, sitemap.xml, structured data, OG images on every bracket | ✅ Met (slug addresses, sitemap, structured data and a shared preview image on all 10 featured brackets) |
| 6 | 10+ featured brackets; genre hubs; crowd stats (champion %, head-to-head) live | 🔴 Not met (10 brackets and crowd stats code live; category filters, no genre hub pages) |
| 7 | Nightly D1 backup running; restore rehearsed and documented in RESTORE.md | ✅ Met (nightly backup succeeded 2026-12-29; rehearsal 2026-12-23 in RESTORE.md) |
| 8 | PRODUCTION_CHECKLIST.md score ≥ 90% | ⚪ Not measured (last scored 2026-12-15 at 50%) |

**Final: 3/8 met, 3 not met, 2 not measured.** See [SPRINT_FINAL_REPORT.md](SPRINT_FINAL_REPORT.md).

---

## Progress Bar (updated each loop)

```
Sprint [█████░░░░░░░░░] 3/8 — Day 14/14 — 2026-12-29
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
