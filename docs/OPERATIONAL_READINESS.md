# Vossan AI — Operational Readiness

**Date:** 2026-12-02  
**Purpose:** Separate existing operational capabilities from procedures that require actual operator capability.  
**Status:** PROCEDURES DEFINED — CAPABILITIES NOT VERIFIED.

---

## 1. Standard

This document does not invent staff, business contacts, addresses, support hours, response-time commitments, or operational capabilities. Items are labeled as:

- **Existing capability** — supported by source or repository evidence.
- **Proposed procedure** — a realistic procedure the operator can adopt; not evidence that it is staffed or active.
- **Owner requirement** — information or capability the owner must supply or confirm.

---

## 2. Existing Capabilities Supported by Repository Evidence

- Local-first workspace works without an account.
- Optional account, authentication, session revocation, device registration, entitlement, sync, backup, community, leaderboard, export, and deletion code paths exist in source.
- Sensitive sync requires separate opt-in and E2EE; plaintext sensitive pushes are rejected in Worker tests.
- Signed Stripe webhook verification and entitlement checks exist in source.
- Legal drafts state that the current source provides in-product export and deletion for many workflows but does not implement a complete external rights-request portal or appeal workflow.
- Audit logging is emitted by the Worker through `emitSafeAuditLog()`; no evidence was found of an external log aggregation or alerting provider.

No repository evidence identifies named support personnel, a verified support address, support hours, an on-call rotation, a status page, an admin panel, 2FA enforcement for operators, external error tracking, or a tested incident-response process.

---

## 3. User Support and Contact Handling

### Existing
- The app config and legal drafts contain a contact-email placeholder (`vossan.contact@gmail.com`). It is not treated as a verified contact.
- In-product help/legal routes and documentation exist in source, but their operational ownership is not verified.

### Proposed Procedure
1. Owner designates one active support contact and one backup contact.
2. Owner publishes the verified contact channel in the app and legal documents.
3. Support requests are categorized as account/access, sync/backup, billing, privacy/rights, security, or general.
4. Each request is logged with a request ID, category, affected user identifier if applicable, and resolution state.
5. Security and privacy/rights requests are escalated immediately to the designated owner.
6. Responses are factual; support does not make legal, refund, compliance, or entitlement promises without approval.

### Owner Requirement
Provide verified contact details, support ownership, coverage expectations, and escalation authority. Do not publish placeholders.

---

## 4. Security Incident Response

### Existing
- Worker security events are emitted as structured audit logs.
- CSRF/origin violations, rate limiting, unknown-route enumeration, and rejected origins are recorded where configured.
- Session and device revocation code paths exist.

### Proposed Procedure
1. **Detect:** Monitor Worker logs, Cloudflare signals, user reports, billing/webhook anomalies, and provider alerts.
2. **Triage:** Assign an incident ID, record time discovered, affected routes/users, preliminary severity, and facts known.
3. **Contain:** Revoke affected sessions/devices, disable compromised keys, apply rate limits or WAF rules, and preserve evidence.
4. **Assess:** Determine whether account data, encrypted keys, payment metadata, or provider keys may be affected.
5. **Notify:** Escalate to the owner and, where legally required, qualified counsel. Do not make legal conclusions without review.
6. **Recover:** Apply the smallest safe fix, verify logs and affected routes, and document restoration.
7. **Review:** Record root cause, timeline, impact, actions, and follow-up controls in a post-incident note.

### Owner Requirement
Identify who can receive reports, revoke access, change configuration, contact counsel, and authorize user/regulator communication.

---

## 5. Account Deletion Requests

### Existing
- Account deletion and cleanup code paths exist in source and Worker tests.
- Clear-auth-cookie and session/device revocation behavior are present.

### Proposed Procedure
1. Confirm the requester controls the account through the existing authentication flow.
2. Confirm whether the user wants an export before deletion.
3. Trigger the in-product deletion flow and record a deletion request ID.
4. Verify account session/device revocation and data cleanup according to implemented behavior.
5. Confirm completion to the user without claiming legal erasure beyond what the implementation and retention policy support.
6. If the in-product flow fails, document the failure and escalate to the operator; do not manually alter production data without authorization.

### Owner Requirement
Define approved retention exceptions, support authority, and evidence standards for completed deletion.

---

## 6. Data Export and Restoration Support

### Existing
- Data portability and cloud backup/restore code paths exist and are covered by tests.
- Legal draft states there is no complete external rights-request portal or appeal workflow.

### Proposed Procedure
1. Direct users to the in-product export workflow where available.
2. Verify identity before any operator-assisted export or restoration.
3. Use the existing export/restore mechanisms only; do not create duplicate data stores.
4. Record request ID, scope, completion state, and user confirmation.
5. Escalate failed restores with error codes and request IDs, without requesting unnecessary personal data.

### Owner Requirement
Confirm who may access backups, how identity is verified, and which restoration actions are authorized.

---

## 7. Billing Disputes and Subscription Support

### Existing
- Stripe Checkout, Billing Portal, signed webhooks, entitlement snapshots, and idempotent webhook processing exist in source.
- Live billing behavior is not verified.
- Price, billing period, renewal, cancellation, refund, tax, chargeback, withdrawal-right, and entitlement-timing terms are unresolved.

### Proposed Procedure
1. Route billing questions to the designated billing support owner.
2. Use the Billing Portal for user-managed subscription actions where available.
3. Record transaction IDs, entitlement state, and webhook event IDs; do not expose secrets.
4. Escalate disputes and refunds to the owner and qualified payment/legal adviser as applicable.
5. Do not perform live Stripe operations under this release-readiness task.

### Owner Requirement
Approve subscription terms, refund/dispute authority, support ownership, and live billing verification separately.

---

## 8. Provider Outages

### Existing
- Gemini and custom-provider restrictions are implemented.
- Custom providers fail closed unless verified by the operator.
- Provider calls are mocked or consent-gated in tests; live provider behavior is not verified.

### Proposed Procedure
1. Confirm the provider status using the provider's official status source.
2. Check Worker logs for provider error categories and request IDs.
3. Notify users factually if the provider is unavailable; do not claim a fix or workaround that does not exist.
4. Do not weaken provider restrictions or bypass eligibility/consent checks during an outage.
5. Verify recovery with controlled tests after the provider reports restoration.

### Owner Requirement
Identify official status sources, communication channels, and who may authorize provider-configuration changes.

---

## 9. Backup and Synchronization Failures

### Existing
- Sync and backup code paths are account-scoped.
- Premium entitlement and E2EE boundaries are enforced in source and tests.
- No external monitoring, alerting, or operator runbook execution was verified.

### Proposed Procedure
1. Capture the user-visible error, route, timestamp, and request ID where available.
2. Confirm account, entitlement, device registration, and revocation state before deeper investigation.
3. Check Durable Object and D1 health through authorized internal access only.
4. Preserve the exact failed mutation IDs for retry; do not duplicate or rewrite stored data.
5. Escalate persistent failures to the operator with logs and affected account scope.
6. After recovery, verify sync cursor/outbox state and confirm with the user.

### Owner Requirement
Define authorized internal access, escalation ownership, and acceptable recovery evidence.

---

## 10. Operational Access Control

### Existing
- Application authentication, session revocation, device registration, and per-user isolation exist in source.

### Not Verified
- No evidence of named operator roles, admin panel, 2FA enforcement, offboarding process, or production access audit was found.

### Proposed Procedure
1. Maintain a named list of people with production access and the minimum scope each requires.
2. Require separate production and preview credentials/secrets.
3. Use individual accounts, not shared credentials.
4. Remove access promptly when no longer needed.
5. Log privileged actions with actor, time, reason, and request/ticket reference where possible.
6. Review access before each release and after personnel changes.

### Owner Requirement
Assign access owners and enforce these controls in Cloudflare and any future admin tooling.

---

## 11. Logging and Sensitive-Data Exposure

### Existing
- Worker audit logging uses structured fields and safe audit helpers.
- Secret-redaction utilities exist.
- Security events use categories such as CORS rejection and CSRF/origin violation.

### Proposed Procedure
1. Never log raw cookies, bearer tokens, API keys, passwords, recovery tokens, Stripe secrets, or webhook signatures.
2. Log request IDs, route, method, status, category, and decision rather than payload contents.
3. Restrict log access to authorized operators.
4. Define log retention based on legal and operational review.
5. Review log samples before release for accidental sensitive-data exposure.

### Owner Requirement
Confirm log retention, access scope, and any external logging provider before production use.

---

## 12. Service Availability and Recovery

### Existing
- Cloudflare Worker, D1, Durable Object, rate-limit, and Pages bindings are configured in Wrangler files.
- Local checks and tests pass; deployed state is not verified.

### Proposed Procedure
1. Verify deployed bindings, secrets, health routes, and error behavior using `docs/PRODUCTION_VERIFICATION_PLAN.md`.
2. Record observed availability and failures; do not publish an uptime target that has not been approved.
3. For Worker failure, inspect deployment state and configuration before rollback.
4. For D1 failure, use authorized backups only after impact assessment; do not run remote migrations under this task.
5. For Durable Object failure, check binding state and coordinator health without creating unnecessary objects.
6. After recovery, re-run health checks and document the timeline.

### Owner Requirement
Define approved availability targets, rollback authority, backup ownership, and recovery-time expectations.

---

## 13. Operational Readiness Summary

### Existing Capabilities
- Source-level auth, entitlement, export, deletion, sync, backup, E2EE, webhook verification, and audit logging.

### Procedures Defined
- Support, incident response, deletion, export/restoration, billing support, provider outages, backup/sync failures, access control, logging, availability, and recovery.

### Capabilities Still Required
- Verified support ownership and contact channels.
- Named incident and escalation authority.
- Rights-request identity verification workflow.
- Approved billing dispute and refund authority.
- Provider status monitoring.
- Authorized production access and log review.
- Access control enforcement and offboarding.
- Availability targets and tested recovery procedures.

---

## 14. Conclusion

**Operational Readiness:** NOT READY

Procedures are documented, but there is no evidence that the actual operator has staffed support, legal escalation, incident response, monitoring, rights-request handling, billing support, production access control, or tested recovery capability. These are release blockers and must not be inferred from documentation alone.
