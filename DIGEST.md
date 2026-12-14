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
