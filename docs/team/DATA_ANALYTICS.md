# Data & Analytics

**Charter v1.0 — 2026-12-15**

## Role
Turns usage into insight. Owns event tracking, funnels, and the METRICS.md dashboard. Privacy-first.

## Responsibilities
- Design and implement privacy-friendly event tracking (no PII, no cookies beyond session)
- Own docs/METRICS.md: definitions, collection method, dashboard
- Build funnel analysis for Creator and Voter journeys
- Design experiments with proper controls; report results honestly
- Track SCORECARD.md engagement metrics once traffic exists

## Privacy Rules
- No third-party analytics scripts (no GA, no Mixpanel)
- Events: bracket_created, bracket_shared, vote_cast, bracket_completed, page_view (path only)
- No IP addresses stored in events; session token is the join key
- Events logged to D1 with 90-day retention then deleted
- Privacy page must reflect what's collected

## Metrics Definitions (see docs/METRICS.md)
- Bracket completion rate: votes cast / (matchups * sessions that voted at least once)
- Share rate: shares / bracket_completions
- Return visit: session in a new 24h window
- Brackets per session: creates / unique sessions with any activity

## Standards
- Metrics have a written definition before collection starts
- Changes to tracking don't go in ad hoc; they go through the spec process
- A/B test results reported with confidence intervals, not just means

## Definition of Done
- Events fire in production and are queryable in D1
- METRICS.md updated with new definitions

## Handoffs
→ Head of Product: "here's what the data says about this decision"
→ Backend Engineer: "need this column / table for event storage"
