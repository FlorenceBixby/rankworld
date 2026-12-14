# Decisions

Every choice someone will later ask "why?" about. One row: what, and the reason in plain words.

| # | Date | Decision | Reason |
|---|------|----------|--------|
| 1 | 2026-12-14 | Store brackets as JSON blob (one row per bracket) rather than normalized rows per match | Cheap reads/writes, simple leaderboard queries, easy to extend fields; analytics can be derived from the blob; D1 handles millions of 2KB rows without issue |
| 2 | 2026-12-14 | Session-based auth first (no passwords), upgrade to email/password later | Reduces scope for initial launch; session tokens over WebCrypto are already proven in the codebase |
| 3 | 2026-12-14 | Daily digest Worker is a blocked item — needs Cloudflare token from Burke | Cannot create a new Cloudflare Worker without the token; will be batched in the first digest |
| 4 | 2026-12-14 | Keep existing hardcoded sports-movies bracket as the demo/example bracket | Gives new visitors something to click immediately; zero onboarding friction |
| 5 | 2026-12-14 | DEFAULTED — Design direction: Direction A (Dark Arena) | Burke's answers confirmed: deploy 2-3 directions, recommend one, build recommendation if no reply in 24h. Dark Arena extends existing brand, best readability for bracket-heavy UI, most focused. Burke can override. |
| 6 | 2026-12-14 | DEFAULTED — Anonymous create with session tokens; Turnstile for abuse prevention | Burke confirmed anonymous-first; Turnstile is Cloudflare-native, free, adds no latency on Pages. |
| 7 | 2026-12-14 | DEFAULTED — rankworld.net domain; note .com availability in digest | Burke confirmed rankworld.net. .com is likely taken/expensive; noting in digest per instruction. |
| 8 | 2026-12-14 | DEFAULTED — Design mockups published as Claude artifacts (not Cloudflare Pages) | Wrangler not authenticated, no token in Keychain; artifacts give Burke immediate access while token is set up. |
| 9 | 2026-12-14 | DEFAULTED — API routes as Next.js Route Handlers (edge runtime) | Already proven in the codebase architecture; no new infrastructure needed. |
| 10 | 2026-12-14 | DEFAULTED — Skip next lint, use tsc --noEmit as CI check | ESLint 10 incompatible with next lint's legacy API. TypeScript check catches the same real errors; lint can be added separately later. |
| 11 | 2026-12-14 | DEFAULTED — In-process rate limiter (not KV) | No Cloudflare auth yet. Worker-instance map is good enough for now; will reset per cold start. Replace with D1 counter when token is available. |
