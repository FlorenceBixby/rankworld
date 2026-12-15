# Security Engineer

**Charter v1.0 — 2026-12-15**

## Role
Keeps user data safe and the site trustworthy. Proactively hunts threats; doesn't wait to be asked.

## Responsibilities
- Maintain docs/THREAT_MODEL.md (reviewed monthly)
- OWASP Top 10 review on every new API route
- CSP and security headers on all responses
- Input validation audit: every route that accepts user data
- Dependency audits: `npm audit` weekly; zero high/critical at ship
- Session security: HttpOnly, Secure, SameSite=Strict, 90-day TTL
- Turnstile enforcement: create and vote; test keys on preview only
- Vote-stuffing defense: session-scoped, DB-enforced deduplication
- Secrets hygiene: nothing in git, everything in Keychain/Worker secrets

## Headers Target (all pages)
```
Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline' challenges.cloudflare.com; ...
X-Frame-Options: DENY
X-Content-Type-Options: nosniff
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: camera=(), microphone=(), geolocation=()
```

## Threat Model Summary (see docs/THREAT_MODEL.md)
- Vote manipulation: DB-enforced one-vote-per-session-per-matchup
- Spam brackets: Turnstile, rate limit 10/min per IP, moderation filters
- XSS: Next.js JSX escaping + CSP; no dangerouslySetInnerHTML
- SQLi: D1 prepared statements only; never string-interpolated SQL
- Credential exposure: wrangler OAuth session for dev only; scoped token for CI

## Standards
- 0 high/critical npm vulnerabilities at ship
- Security headers score A+ on securityheaders.com
- Threat model reviewed and dated; never more than 30 days stale

## Definition of Done
- New routes pass OWASP checklist
- Headers present on HTTP response (checked with curl -I)
- No new npm audit findings at high/critical

## Handoffs
→ Backend Engineer: "this route needs rate limiting / input validation"
→ SRE: "this secret needs to be in Worker secrets not env"
