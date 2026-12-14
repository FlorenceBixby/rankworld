# Digest

How Burke hears about what happened and what is blocked.

**Delivery:** Daily email at 7:00 AM Central to burke.ruder@gmail.com.
**When:** Only when something happened or something needs Burke. No "all clear" email when nothing changed.
**Format:** Needs-Burke list first, then what shipped, then what the reviewer caught.

**Status:** ⚠️ Not yet wired — digest Worker requires Burke's Cloudflare token. This is a blocked item (see DECISIONS.md #3).

---

## Digest log (manual until Worker is live)

### 2026-12-14

**Needs Burke (1 item):**

1. **Cloudflare token for the digest Worker** — The daily digest email needs a Cloudflare Worker. Creating one requires a Cloudflare API token with Workers:Edit scope on the rankworld zone. The dnd-table pattern uses `cos-admin-key` in Keychain. Retrieve with:
   ```
   security find-generic-password -a rankworld-worker -s cloudflare-workers-token -w
   ```
   Or create a new token at dash.cloudflare.com → My Profile → API Tokens → Create Token.

**Shipped:**
- Step 0 complete: PRODUCTION_CHECKLIST.md, docs/GOALS.md, docs/AGENT_RULES.md, DECISIONS.md, BUGS.md, DIGEST.md, docs/AUDIT.md all written and committed.
- Step 1 complete: Full audit in docs/AUDIT.md. Summary: app is a frontend-only prototype, no backend, no persistence, no auth. 0/40 production checklist items done (most are N/A until the backend exists). Friction and data model notes written.

**Reviewer:** No code shipped in Step 0–1; reviewer not needed yet.

---

### 2026-12-14 (session 2)

**Needs Burke (2 items):**

1. **Cloudflare API token** — Required to deploy to production, create the remote D1 database, and wire the digest Worker. Steps:
   ```
   # dash.cloudflare.com → My Profile → API Tokens → Create Token
   # Template: "Edit Cloudflare Workers", scope to rankworld zone
   security add-generic-password -a rankworld-worker -s cloudflare-workers-token -w <token>
   ```

2. **Design direction** — Three directions were built as mockups and emailed. Direction A (Dark Arena) was chosen as the default per the 24h autonomy rule and is now fully built. If you prefer B or C, say so and it can be restyled.

**Shipped (Steps 2–4):**
- Direction A design: dark `#080808` background, orange `#F6821F` accent, monospace labels — full CSS implementation
- Landing page: hero with live demo bracket, "How it works", browse CTA
- `/create`: 3-step bracket creation flow (title/size → add items → review)
- `/b/[token]`: bracket play page with live pick state
- `/browse`: paginated public bracket list
- Backend: D1 schema + migration, anonymous session auth (90-day HttpOnly cookie)
- API routes: `GET/POST /api/brackets`, `GET/PUT /api/brackets/[id]`, `GET /api/session`
- Security headers: `public/_headers` (X-Content-Type-Options, X-Frame-Options, Referrer-Policy, Permissions-Policy)
- Rate limiting: 10 creates/minute/IP
- CI: GitHub Actions typecheck + build on push
- README written

**Blocked (until token):**
- Remote D1 database creation
- Cloudflare Pages deploy (domain live at rankworld.net)
- Digest Worker

**Reviewer:** Automated reviewer pass running (fork agent). Results will be in next commit.

**On .com domain:** Yes, worth buying. rankworld.com is likely taken but check. rankworld.net is a solid fallback. At $12/yr on Cloudflare Registrar it's under cost targets. DEFAULTED to rankworld.net for now.
