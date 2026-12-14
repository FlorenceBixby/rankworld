# Decisions

Every choice someone will later ask "why?" about. One row: what, and the reason in plain words.

| # | Date | Decision | Reason |
|---|------|----------|--------|
| 1 | 2026-12-14 | Store brackets as JSON blob (one row per bracket) rather than normalized rows per match | Cheap reads/writes, simple leaderboard queries, easy to extend fields; analytics can be derived from the blob; D1 handles millions of 2KB rows without issue |
| 2 | 2026-12-14 | Session-based auth first (no passwords), upgrade to email/password later | Reduces scope for initial launch; session tokens over WebCrypto are already proven in the codebase |
| 3 | 2026-12-14 | Daily digest Worker is a blocked item — needs Cloudflare token from Burke | Cannot create a new Cloudflare Worker without the token; will be batched in the first digest |
| 4 | 2026-12-14 | Keep existing hardcoded sports-movies bracket as the demo/example bracket | Gives new visitors something to click immediately; zero onboarding friction |
