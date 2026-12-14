# Production checklist

What "production grade" means for a small app with real users, written from bringing Sunfield up to it in December 2026. It is meant to be copied into the next project and worked through from the top.

**How to use it.** Each item is something you can check. "Done" means you ran it and saw it work, not that the code for it exists. Many items end with a note on how Sunfield does it, so there is something concrete to copy. Where a project genuinely does not need an item, write "not needed, because…" next to it instead of deleting it.

**The order matters.** Sections 1 to 3 come first, because they are what make every later change safe to make. Do not start on features, security or cost while a bad deploy can still reach users unchecked or the data has never been restored.

---

## 0. Before touching anything

- [ ] **Audit first.** Read the code and look at the live system before proposing changes. Write down what is there: what runs where, what data exists, what has no test, what would hurt most to lose.
- [ ] **Write the goals down**, in the repo: why this work is being done, who is involved, what is in the plan and in what order. *(Sunfield: `docs/GOALS.md`.)*
- [ ] **Write the working rules down**, with the reason for each. A rule without a reason gets dropped the first time it is inconvenient. *(`docs/AGENT_RULES.md`.)*
- [ ] **Name what is irreplaceable.** For Sunfield it is campaign data. Everything else is ranked against that.
- [ ] **Start a decisions log.** Every choice someone will later ask "why?" about gets one row: what, and the reason in plain words. *(`docs/DECISIONS.md`.)*
- [ ] **Start a bug list** in the repo: open, and fixed with the commit that fixed it. *(`docs/BUGS.md`.)*

## 1. Every commit is checked

- [ ] **One command runs every check**, and CI runs the same command. *(`npm run check`: type check, lint, page-script check, unit tests, flow tests; about 30 seconds.)*
- [ ] **It needs no network, no secrets and no money**, so anyone can run it, and it cannot fail because a service is down.
- [ ] **The main paths have end-to-end tests** that send real requests to the real server code, with outside services replaced by stand-ins. *(`test/flows/`: sign in, start a night, play turns, with a scripted DM.)*
- [ ] **Test first.** Write the test, watch it fail, then fix. A test that has never failed has not shown it can.
- [ ] **Guard tests for the mistakes that are easy to repeat.** Whenever a class of bug is found, add a test that fails for the whole class. *(Sunfield has these: every route that changes something has a malformed-input test; every setting the code reads exists; no module imports in a circle; the schema document matches the database.)*
- [ ] **Bad input is a 4xx, never a 500.** One place reads request bodies, with a size limit.
- [ ] **One change per commit, with a message that says why.**

## 2. Nothing reaches users unchecked

- [ ] **Two environments.** A preview copy with its own app, database and storage; and production.
- [ ] **Preview holds no real credentials.** If it is filled from production data, sign-ins are removed and passwords, join codes and tokens are replaced, and the script that fills it fails if any are left.
- [ ] **One pipeline, in this order:** checks → migrate and deploy preview → live checks against preview → migrate and deploy production → live checks against production. Each stage runs only if the one before passed.
- [ ] **Live checks act like a user**: they play through the main flow against the deployed site, then clean up what they made. *(`qa/run.mjs`.)*
- [ ] **Automatic rollback.** If production's live checks fail, the previous version is put back without anyone being asked.
- [ ] **Nobody deploys by hand**, and nobody changes the production database by hand.
- [ ] **A daily run of the live checks alone**, so drift is caught on days nothing was pushed.
- [ ] **The main branch is protected**: pull request required, checks must pass, no force pushes. *(Sunfield: not yet. A private repository on GitHub's free plan cannot do this; it needs GitHub Pro.)*
- [ ] **Dependency alerts are on, and get fixed.**

## 3. The data can be got back

- [ ] **Know every place data lives**: database, file storage, in-memory or per-session state. Document each. *(`docs/SCHEMA.md`, checked against the real database by a test.)*
- [ ] **Three layers of recovery:** undo for a single delete (deleted things are kept for 30 days), point-in-time rewind of the database, and a full nightly export kept for a year in separate storage.
- [ ] **Files are backed up too**, not just the database. *(Portraits are copied nightly.)*
- [ ] **A written restore guide**, organised by "pick the smallest tool that fits". *(`docs/RESTORE.md`.)*
- [ ] **A restore rehearsal has actually been run**, for every layer, and its result is written in the guide. A backup that has never been restored is a hope.
- [ ] **The backup reports in.** The system knows when the last backup finished and alerts when one is missed.
- [ ] **Migrations are numbered files, applied by the pipeline**, preview first.
- [ ] **A migration works with the version already live.** The pipeline changes the database first and can roll the app back but never the database. Add columns with defaults; do not rename or drop what live code reads. A test enforces it.
- [ ] **A change to how data is stored ships in two deploys.** First: read both forms, write the old. Then, once that is live: write the new. For a few seconds after any deploy, old and new code both answer.
- [ ] **Deleting real user data needs the owner's yes**, for that specific action, every time.

## 4. Secrets and access

- [ ] **No secret in the repo, in a URL, in a log or in a chat.** Secrets live in the platform's secret store, CI secrets and the owner's keychain; commands read them without printing them.
- [ ] **Each token does one job**, with the smallest permissions that do it. A token shared between projects cannot be rotated without touching all of them. *(Sunfield: not yet. The token used by hand is shared with another project.)*
- [ ] **A written list of every secret**: what reads it, where it is stored, when it expires. *(Sunfield: `test/bindings.test.mjs` lists every secret the app reads; `docs/DIGEST.md` lists what reads the Cloudflare token. Expiry dates are not recorded yet.)*
- [ ] **A rotation has been done once**, following written steps, proving the new one before deleting the old. *(Sunfield: steps written, rotation not yet done; it is on the owner's list.)*
- [ ] **CI workflows are safe to start by someone who can only start them**: nothing a caller types is pasted into a shell command; deploys run only from the main branch. A test enforces it.

## 5. Sign-in and security

- [ ] **A security review by someone who did not write the code**, read-only, before fixing anything. Then fix, then review the fixes.
- [ ] **Passwords** are hashed with a slow, salted hash. **Login cookies** are HttpOnly, Secure and SameSite, expire, and are stored hashed, so a copy of the database signs nobody in.
- [ ] **Wrong passwords are counted** per address and per account, with the same answer and the same work for "wrong password" and "no such user".
- [ ] **Admin access is a header or a login, never a URL parameter.** Wrong admin keys are counted too, and the right key is held off once the count is used up.
- [ ] **Requests from other sites are refused** when they change something (check the `Origin` header).
- [ ] **Security headers on every response**: HSTS, `nosniff`, no framing, a referrer policy, a content security policy.
- [ ] **Everything shown on a page that a user typed is escaped.** Search for every place text reaches HTML.
- [ ] **Redirects only go to this site.** Test with the awkward ones: `//other.example`, `/\other.example`, `/.//other.example`.
- [ ] **The server does not trust numbers the browser sends** when they affect the outcome. Compute them on the server, or check them against what the server asked for. *(Sunfield writes every roll's line itself and accepts only the dice it asked for; rolling on the server is still an open product decision.)*
- [ ] **Outbound calls go only to known hosts** when a user supplies the address.
- [ ] **Every list a user can add to has a maximum.**

## 6. Cost

- [ ] **Every paid action has a daily cap**, enforced in code and tested: model calls, generated images, voice, storage.
- [ ] **Every paid call is logged**: what, for whom, how long, whether it failed. *(`dm_calls`.)*
- [ ] **Anything that can loop has a limit**: retries, retries of retries, scheduled jobs.
- [ ] **Tests and QA spend as little as possible**, and have a budget of their own that fails the run when exceeded.
- [ ] **A daily cost figure reaches the owner**, with an alert over a set amount. *(Sunfield: the figure is in the morning report; a day with nothing to report sends no email.)*
- [ ] **New recurring costs need the owner's yes.**

## 7. Knowing when it is broken

- [ ] **Errors are stored**, grouped, with anything a user typed and anything key-shaped removed.
- [ ] **A daily report, written by the system itself**: did the backup run, errors, limits reached, failed calls, cost. *(`worker/monitor.js`.)*
- [ ] **Alerts are few and each means something.** One stray error is a line in the report, not an alert. Something a user can trigger at will is never an alert. An alert the owner has already been told about is not repeated as news.
- [ ] **The report reaches the owner where he already looks** (email), and says "all clear" in the subject when it is.
- [ ] **Know what the system cannot report**: that it is down entirely. Have one outside check for that. *(Sunfield: the daily QA run from GitHub is the only one, so a full outage could go unnoticed for up to a day.)*
- [ ] **Old data is cleared on a schedule**: expired logins, old logs, expired recovery copies.

## 8. If there is an AI model in the product

- [ ] **Rules live in code, not in the prompt.** If the model must not get a number, a turn order or a permission wrong, the server owns that fact and the model is told it. Prompt wording is for tone.
- [ ] **A time limit and one retry on every call**, with a plain message to the user when it still fails. Set the limit from measured calls, not a guess.
- [ ] **The model's output is treated as untrusted input**: validated, capped, never executed.
- [ ] **What users type cannot pose as the system.** Anything that reaches the model in a "system" voice is written by the server.
- [ ] **An eval set**: a few dozen short scenarios with a rubric, run through the real server, with a recorded baseline and a floor. Run it before and after every change to the prompt, the tools or the model. *(`docs/EVAL.md`: 25 scenarios, about 7 cents a run.)*
- [ ] **The eval has a spending cap and is not in the pipeline.** Model output varies; a gate on it fails at random.
- [ ] **The eval's own graders are tested**, for free, on every commit.
- [ ] **Grade what the user saw**, not only what the model said: the server may correct the model, or lose what it asked for.

## 9. Docs

- [ ] **README**: what it is, how it is built, how to run it, how a change ships, where everything is written down.
- [ ] **CONTRIBUTING**: how to make a change, the traps that tests will catch, what to ask about first.
- [ ] **A new contributor can run the checks and the app with no account and no secrets.** Try it from a clean copy.
- [ ] **Docs that can go stale are checked by a test** where possible (the schema document).

## 10. Working with an AI agent

These are about how the work was run, and they made as much difference as anything above.

- [ ] **Give it a charter.** What it decides alone (technical choices, bug fixes, docs), and the short list it must ask about: tokens and secrets, owner-only actions, product decisions, deleting real data, anything irreversible, new recurring costs.
- [ ] **It does not stop for one blocked item.** Blocked items go on one "needs the owner" list with exact steps; the agent moves to work that is not blocked.
- [ ] **A daily digest, pushed to the owner**: the needs-owner list first, then what shipped, then what the reviewer caught. No digest when nothing happened. *(`docs/DIGEST.md`; emailed by the app itself.)*
- [ ] **A reviewer that did not write the code checks every step before it is pushed**, against the rules, the goals and the plan: contradictions, security, cost, missing tests, and above all **things claimed but not verified**. On Sunfield's last two steps the reviewer found real faults every time it ran, including in the fixes for its own earlier findings.
- [ ] **The written record beats memory.** Before saying something was or was not done, the agent checks commits, CI runs and test logs. Long sessions lose detail.
- [ ] **"Done" means run and observed**, and the report says how. If something was not checked, it says that too.
- [ ] **Say plainly when a rule was not kept.** It happened here (several changes in one commit; fixes pushed before review). Writing it down is what got it fixed.

---

## What this cost and what it found, for Sunfield

For a sense of scale when planning the next one.

- Three days of agent time (2026-12-12 to 2026-12-14, about 140 commits) on an app of about 14,600 lines, with the owner answering a handful of questions. The tests it left behind are about 7,300 lines.
- Running cost added: none beyond storage for backups (a few megabytes). The eval is 7 cents a run, by hand.
- The pipeline stopped one bad deploy before production (a stored-format change shipped in one deploy; it is why the two-deploy rule exists).
- The security review found: text a player could put in the log in the system's voice, a roll total the server never checked, an admin key accepted in URLs, login cookies stored in the clear, and a sign-in redirect that could be pointed elsewhere.
- The reviews of the fixes found: three ways an alert could be lost, an "exactly once" check that silently dropped honest input, and several sentences in the docs that were not true.
- The eval's first two runs found several faults in how the DM plays that showed up on both.
