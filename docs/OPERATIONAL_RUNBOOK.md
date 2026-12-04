# Vossan AI — Operational Runbook

**Date:** 2026-12-04 CST  
**Status:** PROCEDURES DEFINED / OPERATIONAL CAPABILITY NOT VERIFIED.

This runbook does not invent staff, support hours, SLAs, business identity, legal approval, or provider commitments. Every external action requires a named owner and dated evidence.

## Shared incident record

For every operational event record: incident/request ID, time discovered, route/feature, category, affected account scope if known, request ID, observed error category, decision, actor, resolution state, and evidence link. Never record raw cookies, bearer tokens, API keys, recovery tokens, webhook signatures, or provider secrets.

## Support contact and workflow

1. Owner must designate one primary and one backup support contact and publish a verified channel.
2. Categorize requests as account/access, sync/backup, billing, privacy/rights, security, or general.
3. Use the in-product export/deletion flows where available; do not duplicate user data stores.
4. Escalate security and privacy/rights requests immediately to the designated owner.
5. Do not promise legal, refund, compliance, or entitlement outcomes without approval.

## Security incident response

1. Detect via Worker logs, Cloudflare signals, user reports, billing anomalies, and provider alerts.
2. Triage with the shared incident record and preliminary severity.
3. Contain by revoking affected sessions/devices, disabling compromised keys, and applying rate/WAF controls where authorized.
4. Assess potential exposure of account data, E2EE keys, payment metadata, or provider credentials.
5. Escalate to owner and counsel; do not make legal or regulator notifications without review.
6. Recover with the smallest safe change; verify logs and affected routes.
7. Write a post-incident note with timeline, impact, root cause, and follow-ups.

## Account deletion requests

1. Authenticate the requester through the existing account flow.
2. Offer the in-product export before deletion when applicable.
3. Require explicit confirmation (`confirm: true` or `x-meridian-confirm-delete: true`).
4. Verify the durable deletion receipt, session/device revocation, D1 cleanup, and sync coordinator wipe.
5. State only the implemented behavior; do not claim legal erasure beyond the approved retention policy.
6. The 90-day lifecycle and 365-day tombstone defaults are engineering defaults pending legal approval.

## Data export and restoration

1. Direct users to in-product export where available.
2. Verify identity before operator-assisted access.
3. Use the versioned export manifest to confirm included categories, counts, and exclusions.
4. Preserve E2EE envelopes; the server has no decryption keys.
5. For backup restore, verify checksum, account ownership, device authorization, schema version, and user confirmation before applying any restore workflow.
6. Record request ID, scope, completion state, and user confirmation.

## Billing disputes and cancellation

1. Route questions to the designated billing owner.
2. Use the Stripe Billing Portal for user-managed cancellation where available.
3. Record checkout/session/event IDs and entitlement state; never log secrets.
4. Do not promise refunds or dispute outcomes without approved authority.
5. Local webhook verification and idempotency are implemented; live billing verification remains a separate authorized task.

## Provider outages

1. Check the provider’s official status source only.
2. Inspect Worker error categories and request IDs.
3. Communicate factual availability information through the owner-approved channel.
4. Never weaken Gemini eligibility, disclosure, or custom-provider fail-closed controls during an outage.
5. Verify recovery with controlled tests after provider restoration.

## Backup and sync failures

1. Capture the user-visible error, route, timestamp, and request ID.
2. Verify account, entitlement, device registration, and revocation state.
3. Inspect D1/Durable Object health only through authorized access.
4. Preserve exact failed mutation IDs; do not duplicate or rewrite data.
5. Escalate persistent failures with redacted evidence.
6. After recovery, verify sync cursor/outbox state and confirm with the user.

## Operator access control

1. Maintain a named access list with minimum required scope.
2. Use individual accounts, separate production/preview credentials, and 2FA.
3. Remove access promptly when no longer needed.
4. Log privileged actions with actor, time, reason, and request/ticket reference.
5. Review access before each release and after personnel changes.

## Availability and recovery

1. Use only owner-approved availability targets; none are approved as of this report.
2. Follow `docs/PRODUCTION_VERIFICATION_PLAN.md` for authorized checks.
3. For Worker failure, inspect deployment/configuration before rollback.
4. For D1 failure, use authorized backups after impact assessment; no remote migrations under this task.
5. For Durable Object failure, check bindings/health without creating unnecessary objects.
6. Record the timeline and re-run health checks after recovery.
