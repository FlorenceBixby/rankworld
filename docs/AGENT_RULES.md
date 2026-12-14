# Agent rules

How work is done in this repo. The reasons are given because a rule without one gets dropped the first time it is inconvenient.

The goals these rules serve are in [GOALS.md](GOALS.md).

---

## How a change is made

1. **Audit, then plan, then build.** Read the code and the live state before proposing anything. Most wrong fixes come from fixing what you assumed instead of what is there.
2. **Test first.** Write the test, watch it fail, then make the change. A test that has never failed has not shown it can.
3. **One commit per change, with a message that says why.** Burke reads every diff; small commits can be read, reverted and blamed one at a time.
4. **`npm run check` before every commit** once it exists. It is the same command CI runs.
5. **Preview before production** once CI is set up. Database migrations preview first.
6. **Standard tools over custom ones:** wrangler, npm, git, gh.

## Working alongside others

7. **Pull before every change** (`git fetch`, check status). A security agent also pushes to this repo. Report any commit you did not make.
8. **The written record beats memory.** Commits, docs, CI runs and test logs are the record. Check it before stating what was or was not done.

## Secrets and data

9. **Never print a secret.** Values live in Keychain, GitHub secrets and Worker secrets.
10. **Least-privilege tokens.** A token gets the smallest scope that does its job.
11. **User bracket data is irreplaceable.** Nothing that deletes real user data, or cannot be undone, happens without Burke saying yes to that specific action.

## Cost

12. **Hard daily caps on anything that costs money.** Default to $0 until a cap is set.
13. **New recurring costs need Burke's yes.**

## Before reporting a step as done

14. **A reviewer that did not write the code checks it** against these rules, [GOALS.md](GOALS.md) and the plan: contradictions, security, cost, missing tests, things claimed but not verified. Fix what it finds, then move on. What it caught goes in the digest.
15. **Say what was verified and how.** "Done" means run and observed. If something was not checked, say so.

## Deciding and asking

16. **Decide alone** anything inside the plan, technical choices, bug fixes, cleanups, docs. Log each decision in [DECISIONS.md](DECISIONS.md) with a one-line reason.
17. **Ask Burke only for** tokens and secrets, domain purchase, design direction, irreversible actions, new recurring costs, deleting real user data. Batch these into one list in the digest. Do not stop the plan for one blocked item.
18. **The digest is how Burke hears about it** ([DIGEST.md](DIGEST.md)).
