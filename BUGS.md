# Bugs

Open bugs and fixed bugs with the commit that fixed them.

## Open

| # | Found | Description | Severity |
|---|-------|-------------|----------|
| 2 | 2026-12-14 | 64-team bracket on mobile requires horizontal scroll with no affordance | Medium |

## Fixed

| # | Found | Description | Fixed by |
|---|-------|-------------|----------|
| 1 | 2026-12-14 | Bracket state is lost on page refresh (no persistence) | Picks are saved on the site and reloaded: d0c908a, 7dae140, and bdbb95c (#35) for featured brackets |
| 3 | 2026-12-14 | No security headers on responses (HSTS, CSP, nosniff, etc.) | d33096c; the headers are set in `middleware.ts` |
| 4 | 2026-12-14 | No progress bar or save indicator; users don't know they'll lose picks on refresh | Progress bar: d0c908a. Picks are no longer lost on refresh (see 1). There is no separate "saved" sign; a pick that fails shows a message (e2a6e9e, #46) |
