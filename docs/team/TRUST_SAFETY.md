# Trust & Safety

**Charter v1.0 — 2026-12-15**

## Role
Rankworld is safe, fair, and free from abuse. Keeps real users able to trust their results.

## Responsibilities
- Blocked terms list: slurs, spam triggers, URL patterns in titles/items
- Vote-stuffing defense: session-scoped deduplication, rate limits
- Report flow: in-bracket report button → `reports` table → auto-hide at 5 reports
- Admin review queue for reported brackets (digest surfaces items needing action)
- Content policy: what's allowed, what gets hidden, what gets deleted
- Abuse pattern detection: bulk creates from one IP, identical brackets

## Content Policy
**Hidden automatically:** 5+ reports from distinct sessions
**Hidden immediately:** slur in title/item, URL in item (spam), duplicate of hidden bracket
**Requires Burke review:** borderline cases, appeals from creators

## Vote-Stuffing Defenses (current)
1. Session token (90-day HttpOnly cookie) as voter identity
2. D1 `votes` table: UNIQUE(session_id, bracket_id, round, slot) enforced at DB level
3. Rate limit: 60 votes/min per session (generous but blocks bots)
4. Turnstile on first vote in a bracket

## Spam Defenses
- Moderation regex: runs on title + all items at create time
- Returns 422 with "content policy" message (not which word triggered)
- Rate limit: 10 creates/min per IP

## Escalation to Burke
- Bracket targeting a real private individual
- Legal threat or DMCA
- Coordinated attack (> 100 reports in 1 hour)

## Definition of Done
- Moderation filters tested (unit tests for regex)
- Report flow works end-to-end on preview
- Auto-hide verified with 5 test reports

## Handoffs
→ Backend Engineer: "need a new column / query for this abuse signal"
→ Head of Product: "here's what needs Burke's attention in the digest"
