# Decisions

Non-obvious choices, logged with rationale. Each entry: date · what · why.

---

## 2026-12-15 — CI deploys need a new CF API token with Pages scope

**Resolved (noted 2026-12-20):** CI has its own token and publishes rankworld.net from main. Nothing to do.

**Status: needs Burke's action.**

The `CLOUDFLARE_API_TOKEN` GitHub secret currently has `Workers + D1 + zone:read` but the
Pages deploy step needs `Account.Cloudflare Pages:Edit`. Wrangler returns auth error 10000.
Until this is fixed, prod deploys run locally (wrangler OAuth session) and CI skips the
deploy jobs. Everything else in CI (typecheck, tests, Turnstile guard) passes.

**To fix:** Cloudflare dashboard → My Profile → API Tokens → Create Token → use the
"Cloudflare Pages" template → scope to your account → copy token → update the
`CLOUDFLARE_API_TOKEN` secret in the GitHub repo settings.

---

## 2026-12-15 — Security headers moved to middleware.ts

CF Pages `_redirects` and `next.config.ts` headers don't apply to Worker-based
deployments (all requests hit the Worker first). Consolidated all security headers,
redirect rules, and noindex logic into `middleware.ts` so the edge Worker enforces them.

---

## 2026-12-15 — Turnstile bypass button on preview only

Preview builds (via `npm run pages:build:preview`) bake in the CF test sitekey
`1x00000000000000000000AA`. When IS_TEST is true, `Turnstile.tsx` renders a hidden
`[data-testid="turnstile-bypass"]` button instead of the CF widget. Playwright clicks it
to inject the test token, bypassing the CF script loading entirely. The CI guard prevents
the test sitekey from shipping to prod.

---

## 2026-12-15 — git rm --cached (no force push)

Screenshots committed in a previous run were removed via `git rm --cached
docs/screenshots/` (a normal commit that removes them from the index going forward).
They remain in git history at commit `6c39186`. No rewrite, no force push.

---

## 2026-12-16 — Self-merge approved for loop/ PRs

Burke approved the loop self-merging its own PRs when ALL of the following hold:
- CI green AND a separate `independent-review` commit status is set to `success`
- Max 1 merge per run; max 3 loop/ merges per calendar day (Central time)
- Live checks run after deploy; auto-rollback if they fail
- NEVER self-merge: database migrations, auth, sign-in, Turnstile, anything that sends email, or deletes data
- If any release is rolled back, self-merge turns off until Burke re-approves

Implemented in `scripts/self-merge.mjs`, invoked from the loop in `docs/LOOP_INSTRUCTIONS.md`.

- 2026-12-17: Featured bracket picks live only in `votes`; bracket row stays pristine. No migration. Rollback: revert the PR (old shared rows were already polluted by earlier picks and are not repaired here).

---

## 2026-12-20 — No-Vercel check files added to the merge guard's never list

Burke approved: "Update Rankworld's merge guard so the loop can never merge changes to the no-Vercel check files."
`scripts/self-merge.mjs` now refuses any PR touching a path starting with `scripts/no-vercel`
(`no-vercel.mjs`, `no-vercel.selftest.mjs`, `no-vercel.exceptions.json`), including renames and deletes.
The workflow step that runs the check is in `.github/workflows/ci.yml` (already covered by `^\.github\/`), and the guard file
itself is already covered by `^scripts\/self-merge`. Scope: this one guard change only. This PR changes the guard, so it
is merged by hand at the reviewed commit, not through the guard. Rollback: revert the PR.

---

## 2026-12-23 — Nightly D1 backup to R2 as its own Worker

Burke's order of work (item 7). R2 bucket `rankworld-backups` (private, free tier) and Worker `rankworld-backup` (cron 08:00 UTC).
It reads D1 through a binding, so no API token is stored; it keeps 30 days and never deletes the newest 7; it records `status.json`
and fails the run loudly. Deployed by its own workflow (`backup-worker.yml`), not `ci.yml`, so a backup problem can never roll back a site release.
No email on failure: Burke banned "needs you" emails; an URGENT-only alert is offered as an option, not built.
Rollback: delete the Worker and the workflow; the bucket can stay.


---

## 2026-12-26 — Burke approved merging #45 and #46 by hand

Both touch paths the merge guard leaves to Burke, so neither went through the guard. He approved these two by number.
Each still needed green checks and a separate reviewer's `independent-review` success on the exact commit merged, and was
squash-merged pinned to that commit. The guard and its never list are unchanged. Rollback: revert the PR.

---

## 2026-12-27 — How crowd stats are counted and when they show

- **Source:** the `votes` table, read when asked for. No migration, no stored totals. One bounded read (5,000 votes at most) per
  bracket, kept for a minute per Worker instance. Past that limit the panel says it is based on a sample.
- **Featured brackets only.** There each visitor fills in their own copy. Any other bracket is one shared copy, so it has no crowd.
- **Champion %:** of visitors who picked every matchup, the share whose champion was X.
- **Head-to-head win rate:** of visitors who had X and Y meet, the share who picked X. Picks that no longer fit are skipped, as on the page.
- **Minimum 10 people** for each figure, applied on the server. Below that, a plain note and no percentage.
- **Shown once the bracket has a champion,** so the crowd can't sway picks.
- Served by `GET /api/brackets/[id]?crowd=1`, because new Next.js route files aren't allowed. Rollback: revert the PR.

---

## 2026-12-29 — How picks on a shared bracket are saved

- **Changing a pick** opens every later matchup that followed from it again, and now that includes the final and the champion. The final
  takes only the winners of the two sides.
- **Making a pick that is already made** keeps every later pick, so friends filling in the same bracket don't undo each other.
- **Picks at the same moment are all kept.** A pick is saved only over the version it was made on (`UPDATE … WHERE data = ?`). If someone
  else saved first, it is made again on theirs, five tries in all, then a 409, which the page shows as "That pick didn't save. Try again."
  The vote is recorded once the bracket is saved. The whole text is compared because `updated_at` counts in seconds; a version column
  would need a migration.
- **Featured brackets** are unchanged: each visitor has their own copy.
- No migration and no change to saved data. Rollback: revert the PR.

---

## 2026-12-29 — Checks after a deploy wait for slow routes; the merge guard's test no longer depends on the clock

Burke approved: "yes to all the D&D and Rankworld decisions". For Rankworld that covered these two changes.

- **Retry after a deploy.** The smoke test (`.github/workflows/ci.yml`) and the live checks (`scripts/live-check.mjs`) used to fail when
  a route answered 404 a few seconds after a deploy, even though it worked moments later. That stopped two good releases: `/create` on
  2026-12-28 and `/api/brackets` on 2026-12-29. Seeing the new SHA on the homepage doesn't mean the other routes are ready. Every check
  now gets 7 tries, 10 seconds apart. A route that stays down still fails the release, and the rollback is unchanged. No check was removed.
- **Old version still answering.** For a few minutes after a deploy the old version can answer some live requests. More tries must not let
  its answers stand in for a broken new route, so a live page check passes only on an answer whose `x-deploy-sha` tag is the new SHA. An old
  answer is asked again and is not one of the 7 tries. The API has no such tag, so it needs 5 good answers in a row where one used to be
  enough. That was the smallest option: keeping the old 3 quick tries would leave the 404 above, and a tag on the API would change the app.
- **Time limit.** No new round of live checks starts after 6.5 minutes, so the step ends inside its 7 minutes when requests take 2 seconds.
  If slower requests overrun it, the step counts as failed and the rollback runs, so an overrun can't let a bad release through.
- **Overnight test.** "refuses when 3 loop/ PRs already merged today" failed between midnight and 3:30 AM Central, because its sample
  merges were then from the day before. It now sets the clock itself, in winter and summer time. The guard's rules are unchanged.

Both files are on the guard's never list, so Burke's approval is what allows the merge, by hand. Rollback: revert the PR.

---

## 2026-12-29 — Content policy allows Cloudflare's analytics script

- **What:** `script-src` now also lists `static.cloudflareinsights.com/beacon.min.js/`, in `middleware.ts` and `next.config.ts`. Cloudflare adds
  that script to each page by itself, and the policy didn't list it, so page visits weren't counted.
- **Only that folder,** not the whole host. `connect-src` is unchanged: the script reports to the site's own `/cdn-cgi/rum`.
- `src/__tests__/headers.test.ts` holds the full policy and checks that both files send the same one. Rollback: revert the PR.

## 2026-12-29 — One version each of postcss and ws

`overrides` in `package.json` makes every package use the same `postcss` 8.5.x and `ws` 8.23.x, inside the major versions already in use. The built
CSS is byte for byte the same. The overrides can go when Next.js and next-on-pages do. Rollback: revert the PR.

---

## 2026-12-30 — Privacy and terms are plain HTML files

- **What:** `/privacy` and `/terms` are files in `public/` without any script of their own, so they move to the next framework as they are. They are made by
  `node scripts/build-legal.mjs` from `legal/`. A rewrite in `next.config.ts` opens them without `.html`; it goes when the site leaves Next.js.
- **Values:** the contact address, name, minimum age, reply time, law and date are in one file, `legal/values.json`. A test and the build script refuse a value that
  is missing, a placeholder, or not a real address, date or number, so the pages can't be released half filled.
- **Visit counting:** Cloudflare adds its script to these pages as to every other, so their own policy lets in that one script. What the page says
  about it comes from Cloudflare's documentation ("RUM beacon for Web Analytics" and "Dimensions", read 2026-12-30).
- **Promises:** other tests tie what the page says (cookies, backups, smallest total) to the code. Change one and the other has to follow.

## 2026-12-30 — A share picture for each public bracket, from its own Worker

Burke wants "a unique share image per bracket" before he posts about the site. `workers/og` draws it at
`/og/<share token>/<version>.png` (1200x630: name, title, category, size, four entries). Deployed by `og-worker.yml`, not `ci.yml`.

- **Why a Worker:** pictures made ahead of time would cover the featured brackets only, and every bracket people make is the point
  of sharing. It uses nothing from the site's framework, so it stays when that changes.
- **Who gets one:** public brackets, the ones Browse and the sitemap list. Everything else, and every failure, gets the plain `/og.png`.
- **Version:** a fingerprint of what the picture shows, so a new picture has a new address. Picks don't change it.
- **Drawing:** HarfBuzz turns text into outlines and resvg draws them. No visitor's text is in the SVG. Fonts cover Latin, Greek, Cyrillic,
  Arabic, Hebrew, Devanagari, Thai, Chinese, Japanese, Korean and emoji (one colour). A title in another script gets the plain picture.
- **Limits:** one database read per request, one drawing per bracket and version in each Cloudflare location, 60 drawings a minute per instance, 300 KB.
- **Requests that are cut off:** a font or a drawing that others wait for belongs to the request that started it, so it is handed to
  `waitUntil` at once. A font gets 5 seconds and a picture 8; then the plain picture is sent, and the next request starts again. The
  drawing engines are ready before the first request. Compatibility date 2024-10-14, for `handle_cross_request_promise_resolution`,
  the only default that changes between it and the date before (2024-09-23).
- **Memory:** each font is loaded once for all requests.
- **Cached copies** are kept under an address nobody can open (`share-pictures.invalid`), so they are reached only through the Worker's
  check that the bracket is public.
- **CPU:** about 30 to 60 ms a picture and 130 ms at worst, on a Mac. The Workers Free plan allows 10 ms, so this needs the Paid plan.
- **Logs:** only the Worker's own error lines. Cloudflare's log of each request is off (`invocation_logs = false`), because it would hold visitors' addresses.
- **Order:** the Worker first. Only when a picture opens on rankworld.net does the change to `/b/` pages follow, in its own pull request.
- **Rollback:** revert the page change first, then the Worker (`wrangler rollback`, or delete it and its route). Without the Worker those addresses are 404s.

## 2026-12-30 — The bracket page stays still, and goes along with the visitor

- **Messages and the human check** lie over the bottom of the screen instead of above the bracket, where each one that came or went moved
  every entry. Keeping room free above it would leave a hole for the many visitors who never see a check, and scroll out of sight in a big bracket.
- **Next match:** after a saved pick, if no open entry is on screen, the next one is scrolled to. Not while a finger is down, nor when the visitor
  has moved the page since the pick. One mechanism with the keyboard's: a key also moves focus.
- **Taps while a pick is saving** are saved in turn. This replaces "still not queued" above. Only a tap on the other entry of the match being
  saved isn't counted, and taps waiting behind a pick that failed; both are said on screen.
- **Layout:** `src/lib/bracketlayout.ts` places every match, 16 px between matches and 4 inside, so nothing scrolls up and down inside the bracket.
- **Report** asks once before it sends.
- **Rollback:** revert the PR.

## 2026-12-30 — A repeated tap never lands on what the page has just moved

- **What:** once the page has moved itself (the next match scrolled in, the Report question or Try again gone), a tap within 48 px of the
  tap before isn't counted until 0.475 s after that tap, nor until 0.25 s after the page stopped. While the page moves no entry can be tapped. A tap
  somewhere else counts as soon as it stands still. A tap on an entry or button that isn't counted is said on screen.
- **Keys:** the same for Enter and Space on what the page has just given focus to; after Tab, an arrow or a tap they count at once.
  A key pressed in the instant that nothing has focus, between a pick being shown as saved and focus moving on, is heard too, as part of the repeat.
- **Why these numbers:** accidental double taps come up to 0.45 s apart, so a little more than that. Nobody has read a new match
  sooner than 0.25 s after it stopped. A first version waited 0.7 s after the page had stopped, which dropped picks of people who are just quick. Now a pick 0.3 s after the
  page stopped counts, unless it is also within 0.475 s of the pick before: then it can't be told from a double tap, and a dropped pick is better
  than a wrong one. That only happens when the answer takes under about 0.18 s and there is no smooth scroll.
- **A match just saved** is closed to taps at once, not only when the page has drawn it: a tap on its other entry in that instant changed the pick.
- **A second tap that is down when the answer comes** no longer keeps the page from going on to the next match; it goes once the finger is up.
- **A scroll that a browser drops halfway,** as WebKit does now and then, is finished at once when 0.2 s have passed and the match isn't on screen.
- **How:** `src/lib/tapguard.ts` follows where things are, because not every browser says when scrolling has ended.
- **Rollback:** revert the PR.

## 2027-01-01 — A key press on an entry out of view shows it first, and the next press picks

- **What:** when Enter, Space or a screen reader's press lands on an entry that is out of view, the page brings its match on screen at once and says
  "That match was off screen. Press again to pick." Focus stays on the entry, and the next press picks. A second press in the same instant counts as part
  of the first, as after any move of the page. If the match has left the screen again, it is shown again. Taps and clicks with a pointer work as before.
- **Why:** focus can be on an entry the visitor has scrolled away from. A pick should be of something they can see.
- **In view** means that the middle of the entry is on screen with nothing over it. If a match was just brought and nothing brings it closer, as on
  a very small screen, the next press picks.
- **Short screens:** at a height of 310 px or less, such as a small window at 400% zoom, the bars at the top scroll along with the page, so a whole match
  fits above the message.
- **Left as it is:** with the page zoomed in by a trackpad pinch, what counts as in view is measured by the whole window, as before.
- **Rollback:** revert the PR.

## 2027-01-01 — The browser tests run on GitHub for every pull request

- **What:** `.github/workflows/browser-tests.yml` runs all of `e2e/` in eight parts side by side, each with its own build, database and one
  browser. One last check, **Browser tests**, passes only when every part did. It wasn't required for a merge at first; since 2027-01-02 it is (see below).
- **Why parts:** one after another the tests take too long to wait for, and two browsers on one machine would disturb the tests that time taps.
- **No second tries:** a test that fails fails the run, so an unsteady test is seen instead of hidden.
- **Nothing left out:** `src/__tests__/browser-tests.test.ts` compares the parts with the full list of tests.
- **After a failure** the report and traces are kept for five days. The run has no secrets.
- **Rollback:** delete the workflow and that test. The check is required now, so follow the rollback of 2027-01-02 below first, or nothing can be merged.

## 2027-01-01 — A second tap on the last pick leaves the visitor on their result

- **What:** for one second after the result appears, a tap within 48 px of the last pick presses no link or button that came there, and the page
  says so. A tap anywhere else opens a link at once, and keys and screen readers work as before.
- **Why longer than for a match:** the result comes in where the next match is expected, and it takes 0.3 s to fade in. With a quick answer, a
  second tap 0.5 to 0.7 s after the last pick landed on "Make your own" and left the page. It loses the result, not just one match.
- **The links at the top and the foot** now follow the rule for repeated taps too: between matches as entries do, after the last pick for that second.
- **Rollback:** revert the PR.

## 2027-01-01 — A browser that keeps no cookies is told that its earlier picks weren't kept

- **What:** on a public bracket, if the site didn't know who made a pick and there were already picks on screen when it was made, the page says
  "Your earlier picks weren't kept. If this browser blocks cookies, allow them for this site and pick again." Burke approved the wording on 2027-01-01.
- **Why:** on a public bracket only the visitor cookie says whose picks they are. Without it each pick belongs to a new visitor, and the earlier ones
  left the page without a word.
- **How:** the answer to a pick has a new field, `newVisitor`. The page doesn't guess from picks missing in the answer: another tab, or answers
  that overtake each other, make picks go missing for visitors whose cookies work. An answer without the field shows no message.
- **When cookies do work** the message comes only if the visit has expired (after 90 days) or the cookies were cleared while the page was open. The next
  pick then starts a new visit and the earlier picks really are lost, so the message is right.
- **Not said,** in three rare cases where picks are lost as before and no message comes:
  - Two tabs each make a visitor's very first pick at the same moment: one of the two picks is lost.
  - The cookies were cleared, or the visit expired, with the page open, and a new visit began in another tab before the next pick here. The site
    knows that new visitor, so it can't tell that the picks on this page were another's.
  - In a browser that keeps no cookies, the answer to the first pick got lost and the visitor presses Try again. That saves the pick, but after an
    answer that got lost the page also reads the bracket once more. That read finds no visitor, and the page is empty.
- **Nothing else changes:** the pick just made is saved as before. Brackets that visitors made, where everyone fills in the same copy, never show it.
- **Rollback:** revert the PR.

## 2027-01-02 — The browser tests are required for a merge

- **What:** a pull request can be merged only when the check **Browser tests** has passed on its newest commit. Burke decided this on 2027-01-01.
  The merge guard (`scripts/self-merge.mjs`) refuses while it is missing, still running, failed or skipped. GitHub's own rules for `main` ask for it
  too, set once this was merged. Only the check for all parts together is required, so the parts can change without touching those rules.
- **A rare false alarm is gone first:** the tests that time a second press note once a frame when the page last changed. If an answer came in the
  same frame as the press, they took the new match for one that had been on screen for a while. Now they also look at the moment of the press.
- **Rollback:** take **Browser tests** off GitHub's required checks for `main` first, then revert the PR. The other way round, the revert itself
  has to wait for the check.
