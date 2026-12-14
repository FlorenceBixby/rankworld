# Goals

Why this work is being done, who is doing it, and what the plan is.
Any session, human or AI, should be able to pick the work up cold from this file.

Written 2026-12-14. If this file and a chat message disagree, the newer instruction from Burke wins, and this file gets updated.

---

## Why

Rankworld is a bracket tournament app — make a bracket for anything, share it, let friends vote, see rankings. The goal is to design and ship it publicly, reaching a point where a stranger can land on it, create a bracket, share it, and play.

Constraints Burke set:
- No AI features without approval.
- Costs must stay near $5/month. Hard daily caps on anything that costs money.
- Domain: **don't buy one** — stop and ask first.

## Who

- **Burke** owns the project, the Cloudflare account, and every secret. Reads the daily digest (see [DIGEST.md](DIGEST.md)); does not relay messages between steps.
- **The AI agent** runs the plan below to the end without waiting between steps, under [AGENT_RULES.md](AGENT_RULES.md).
- **A security agent** also pushes to this repo (dependency fixes). Pull before every change and report commits you did not make.

## What the agent decides alone, and what it asks

Decides alone: technical choices, bug fixes, design execution after direction is picked, cleanups, docs. Each decision is logged in [DECISIONS.md](DECISIONS.md) with a one-line reason.

Stops and asks Burke only for:

- tokens and secrets;
- buying a domain;
- picking the design direction (Step 2);
- anything irreversible;
- new recurring costs;
- deleting real user data.

Blocked items are batched into one "needs Burke" list in the digest. One blocked item does not stop the plan.

---

## The plan, in order

### Step 0 — Set up repo for autonomy ✅

- [x] Copy and adapt PRODUCTION_CHECKLIST.md from dnd-table
- [x] Create docs/AGENT_RULES.md, docs/GOALS.md, DECISIONS.md, BUGS.md, DIGEST.md
- [ ] Daily 7:00 AM Central digest email to burke.ruder@gmail.com — **blocked on Burke's Cloudflare token** (see DECISIONS.md)

### Step 1 — Audit (no code)

- [x] Score Rankworld against PRODUCTION_CHECKLIST.md (see [AUDIT.md](AUDIT.md))
- [x] First-time user friction walk-through
- [x] Data model review for scale

### Step 2 — Design

- Produce 2–3 design directions, mockups in preview
- **Stop and ask Burke** to pick a direction
- Write DESIGN.md after pick

### Step 3 — Build screen by screen

- Landing page with how-it-works
- Bracket creator flow
- Pick/voting screen
- Results/leaderboard
- Sharing (unique bracket URLs)
- Auth (optional — session-based to start)

### Step 4 — Production-grade

- Work through PRODUCTION_CHECKLIST.md in order: CI, two environments, data backup, secrets, security, cost, monitoring

### Step 5 — Ready for public

- README updated
- Final reviewer pass
- Announcement copy ready for Burke
