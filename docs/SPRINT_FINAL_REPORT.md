# Sprint final report: 15 to 29 December 2026

Checked in the early hours of 29 December (Central) against https://rankworld.net, running `5ae217a`, the head of `main` at the time.

## In short

The site is faster, readable by search engines, has ten featured brackets and has a nightly backup. Three of the eight exit criteria pass, three fail and two were not measured. Nobody has finished a featured bracket yet, so the crowd stats have nothing to show.

## Exit criteria

| # | Criterion | Result | Evidence |
|---|-----------|--------|----------|
| 1 | All 4 personas complete core tasks on mobile with no dead ends or confusion | **Not measured** | Only 3 personas are scripted, the script was not run for this report, and nothing was tried on a real phone. At 375px the live pages load without sideways scroll, and Create reaches the Review step (not submitted). No pick was made on the live site for this report. |
| 2 | Lighthouse mobile 90+ on performance, accessibility, best practices, SEO on every key page | **Pass** | Median of 3 runs on 5 pages; lowest median is 91. Table below. |
| 3 | axe: 0 violations; full keyboard flow on all core flows | **Fail** | 0 WCAG A and AA violations on 14 live pages at 375, 768 and 1280px. One violation in an error state: the spoken label of the "Try again" button does not contain its visible text. Create was completed by keyboard up to Review; picking by keyboard was not re-run on the live site. |
| 4 | Security: 0 high/critical vulns; headers grade A; Turnstile, rate limits and moderation verified | **Fail** | Not met as written. |
| 5 | SEO: slug URLs, sitemap.xml, structured data, OG images on every bracket | **Pass** | All 10 featured brackets are in the sitemap with slug addresses, and each page has a matching canonical address, structured data and a preview image. The image is the same on every page. |
| 6 | 10+ featured brackets; genre hubs; crowd stats (champion %, head-to-head) live | **Fail** | 10 featured brackets are live and the crowd stats code is live. There are no genre hub pages, only category filters on Browse. |
| 7 | Nightly D1 backup running; restore rehearsed and documented in RESTORE.md | **Pass** | The backup's status file reports success on 29 December at 08:00 UTC. A rehearsal on 23 December passed and is written up in [RESTORE.md](RESTORE.md). It used the backup code on a fresh snapshot; a restore from a nightly file has not been tried. |
| 8 | PRODUCTION_CHECKLIST.md score 90% or more | **Not measured** | Last scored on 15 December, at 50% (33 of 66). Not scored again since. |

### Lighthouse (mobile, live site)

Lighthouse 13.9.1, default mobile settings, run from one computer. Median of 3 runs.

| Page | Performance | Accessibility | Best practices | SEO |
|---|---|---|---|---|
| Home | 99 | 100 | 92 | 100 |
| Browse | 99 | 98 | 92 | 100 |
| Create | 99 | 98 | 92 | 91 |
| 8-item bracket (animated movies) | 99 | 98 | 92 | 100 |
| 16-item bracket (albums) | 99 | 98 | 92 | 100 |

The slowest single runs scored 78 for performance on Home and 89 on the 8-item bracket. Largest contentful paint was 1.5 to 1.6 seconds.

## What shipped

- Pages are built on the server, so search engines see their content. Sitemap, structured data and readable bracket addresses.
- A faster home page, Browse and Create.
- Ten featured brackets, six of them linked from the home page.
- Each visitor fills in their own copy of a featured bracket.
- Category filters on Browse, next steps on the champion screen, the phone share sheet and a link preview image.
- Keyboard play, a fix for voting that was not working, a "Try again" button and correct round names.
- Crowd stats on a finished featured bracket. Percentages appear once 10 people have finished it.
- A nightly database backup with a restore guide.
- Releases go through checks, a preview and live checks, with automatic rollback.

## What did not ship

- Genre hub pages, trending and newest lists.
- A preview image for each bracket, and a result image to share.
- A champion celebration animation.
- Privacy and terms pages, which the plan requires before a public launch.
- A fourth persona, browser flow tests in the repo and a new checklist score.

The launch is still a soft launch for friends. This report does not change that.

## Use so far

None of the 10 featured brackets has been finished by anyone. Completion rate, share rate and return visits have not been measured.

## Scorecard, start and end

| Measure | 15 December | 29 December |
|---|---|---|
| Home page LCP | 1.25 s (throttled preview) | 1.5 s (Lighthouse, live; a different method, so not comparable) |
| Lighthouse scores | not run | 91 or better (medians) |
| Server-rendered pages | 0 of 4 | 3 of 4 (Create runs in the browser) |
| sitemap.xml and structured data | none | both live |
| Readable bracket addresses | no | yes |
| Keyboard voting | not possible | works (last checked on a local build, 24 December) |
| Featured brackets | 0 | 10 |
| Unit tests | 12 | 332 |

Before-and-after screenshots are not included: there is no matching "before" set in the repo.

## What is next

**Move off Next.js.** The site is built on Next.js, and the project rule is to move to a Vite-based framework such as React Router, with Hono for the API, after the sprint. Until then, new Next.js pages are ruled out, which is why genre pages and per-bracket images have waited. The aim is the same site, same addresses and same data, on the new base. No plan or date has been written yet.

The sprint plan says maintenance mode follows: a weekly health check and fixes, with new features only on request.

### Ten ideas for later

1. A preview image for each bracket, showing its title.
2. Genre pages with their own titles.
3. Trending and newest lists.
4. A result image with your champion and how many agree.
5. Upsets against the seeding in the crowd stats.
6. A champion celebration.
7. Paging on Browse, which shows 20 brackets at most.
8. Enter moves to the next box when adding items.
9. A way to send feedback from a bracket page.
10. A label fix for the "Try again" button (criterion 3).
