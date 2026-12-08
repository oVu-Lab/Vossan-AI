# Vossan AI Moderation, Emergency & Law Enforcement Runbook
Last updated: December 2026

## 1. Admin Access Security
- All `/api/admin/*` endpoints require `ADMIN_MODERATION_SECRET` AND must sit behind Cloudflare Access with MFA enforced (`CF_ACCESS_TEAM_DOMAIN` + `CF_ACCESS_AUD`).
- Verified `Cf-Access-Jwt-Assertion` JWTs attribute actions to the verified moderator email; unverified email headers are ignored (`actor = 'admin-secret'`).

## 2. Imminent-Harm & Self-Harm Emergencies
- Reports involving credible threats to life or self-harm with a stated plan enter the **urgent queue**.
- The reporting UI immediately displays crisis resources (988 Suicide & Crisis Lifeline, Crisis Text Line HOME to 741741, 911).
- For credible imminent threats to life or safety, contact local emergency services or submit an emergency tip to the FBI (`tips.fbi.gov`) disclosing only the minimum necessary data (account email, timestamps, relevant post text).

## 3. Severe Violations (Immediate Permanent Ban)
- CSAM or sexual content involving minors, sexual content aimed at a teen-segment user, credible threats of violence, or doxxing skip the strike ladder: immediate permanent ban + `legal_hold = 1` + urgent queue + NCMEC procedure (`docs/compliance/CSAM_NCMEC_reporting_procedure.md`).

## 4. Law Enforcement & Legal Data Requests
- Accepted only via `vossan.contact@gmail.com` with subject `[LEGAL REQUEST]`.
- Require valid legal process (subpoena, court order, warrant) except for verified emergency disclosure requests.
- Log every incoming legal request, legal basis, reviewer, and disclosure in the moderation audit trail.

## 5. Under-13 Fast Purge (COPPA)
When Vossan AI obtains actual knowledge that a cloud account holder is under 13 (from a report with reason "Someone may be under 13", from support correspondence, or from the user's own writing), an admin runs the fast purge immediately — do not wait for a weekly review cycle.
- Endpoint: `POST /api/admin/compliance/users/:userId/under-13-purge` with the `X-Vossan-Admin-Secret` header and an allowed `Origin` header (see §1). No user session is required.
- What it does, in order: (1) revokes all sessions and devices immediately; (2) deletes synced records, XP entries, day sessions, auth tokens, and the user's own reports/blocks; (3) deletes all of the user's posts and comments EXCEPT those with `legal_hold = 1`; (4) scrubs profile PII (email, display name, handle, bio) and marks the account `deleted`; (5) writes a non-identifying audit row (`action = 'coppa_under_13_purge'`, accountIdHash/userId only — never an email in `details_json`).
- `legal_hold = 1` posts/comments are preserved for mandatory reporting retention: they stay soft-hidden (`hidden_by_moderation`) with `title`/`body` preserved INTACT in D1 — never overwritten with `[removed]` — because they are mandatory 1-year NCMEC / law-enforcement evidence. They are invisible to every public query (feed/detail only ever return `status = 'active'`). Set `legal_hold = 1` on content BEFORE running the purge when it is evidence for a CSAM/NCMEC report or a law-enforcement request.
- After the purge, verify: `moderation_audit_log` contains the `coppa_under_13_purge` row; the user cannot sign in (sessions revoked); no post/comment by that user is visible in either Community segment except legal-hold rows, which are hidden.

## 6. Strike Ladder, Appeals, and the Permanent-Ban Fix
- Ladder: 1st strike = warning, 2nd = 24-hour posting pause, 3rd = 7-day suspension, 4th = permanent Community ban. Issue via `POST /api/admin/moderation/strikes` (`strikeType`: `warning` | `pause_24h` | `suspend_7d` | `permanent_ban`).
- Appeals: users submit from Profile > Account Standing (`POST /api/community/appeals`). Resolve via `POST /api/admin/moderation/appeals/:appealId/resolve` with `outcome` `upheld` | `overturned`. The appeal id IS the strike id.
- Permanent-ban fix: overturning an appeal clears the ban ONLY when no other permanent-ban strike remains, and clears a pause ONLY when no other active pause/suspension strike still applies. Never clear `community_banned_at_ms` by hand — resolve the appeals and let the service recompute.
- A Community ban never deletes the local workspace; the user can always export local data.

## 7. Brigading (Coordinated Report Floods)
- Brigading is detected PURELY server-side: >= 3 reports on the same target within 15 minutes from accounts created less than 7 days ago. A client-supplied `brigadingDetected` value is never trusted — `POST /api/community/reports` ignores it.
- When a report is flagged `brigading_detected` (coordinated flood), the content is NOT auto-hidden even at the 3-report threshold. The report carries `admin_note` explaining the hold.
- EXCEPTION — brigading NEVER protects urgent safety reports: reasons `under_13`, `sexual_content`, `eating_disorder_self_harm`, and `illegal_harmful` still auto-hide at the threshold and still get urgent handling even when brigading is detected.
- Admin review: read the flagged reports, check whether the reporters are real distinct users, then either dismiss the reports (content stays) or action them (hide + strike the author if the content violates the guidelines). Never auto-hide on report count alone while a brigading flag is open.

## 8. Layer 2 AI Screening (Optional)
- Community posts/comments pass Layer 1 deterministic filtering always. Layer 2 AI screening runs ONLY when the operator configured an OpenAI-compatible Moderation API (`MODERATION_AI_ENDPOINT`, `MODERATION_AI_API_KEY`, `MODERATION_AI_MODEL`) AND the user consented. It transmits ONLY the raw post/comment text — no userId, email, handle, age band, or IP.
- Flagged content is rejected with `400 AI_SAFETY_REJECTED`. Severe categories (sexual/minors, self-harm, violence) write an urgent `moderation_audit_log` entry (`ai_moderation_urgent_flag`); content is never hard-deleted by the adapter.
- Provider error/timeout: fail-closed (`MODERATION_AI_FAIL_CLOSED=true`) rejects with `503 MODERATION_SERVICE_UNAVAILABLE`; fail-open falls back to Layer 1 and writes an `ai_moderation_provider_error` audit warning.
- Users withdraw consent from Profile > Account Standing (AI moderation toggle). Withdrawal PAUSES new Community posts and comments (`403 COMMUNITY_MODERATION_CONSENT_REQUIRED`) until the user re-confirms; it never deletes the audit log, and the local workspace and account export keep working.

## 9. Admin Community Queue & Actions
All endpoints below require `authenticateAdminRequest` (see §1). No user session is required.
- `GET /api/admin/community/reports?status=open` — open content + leaderboard-nickname reports queue, newest first (`status=open|actioned|dismissed|all`). Each row carries the reason, reporter, brigading flag, admin note, and the target post title / comment body / reported handle.
- `POST /api/admin/community/posts/:id/remove` `{ legalHold?: boolean }` — soft-hides the post (`status = 'hidden_by_moderation'`), PRESERVES the full `title`/`body` intact, sets `legal_hold = 1` when requested, and writes a `moderation_audit_log` row (`admin_post_removed`).
- `POST /api/admin/community/users/:userId/ban` `{ reason, revokeSessions?: boolean }` — permanent Community ban via the strike ladder plus optional revocation of all the user's sessions, and writes a `moderation_audit_log` row (`admin_user_banned`).
- `GET /api/admin/community/appeals?status=pending` — pending (default) or recent appeals (`status=pending|all`). The appeal id IS the strike id; resolve via `POST /api/admin/moderation/appeals/:appealId/resolve` (see §6).
- Display names / handles: reserved staff words (`admin`, `moderator`, `vossan`, `official`) and contact info (URLs, emails, phone numbers, `@handles`) are rejected at registration (`400 INVALID_DISPLAY_NAME` / `400 INVALID_HANDLE`) and on `PATCH /api/auth/profile` (`400 INVALID_DISPLAY_NAME`).
