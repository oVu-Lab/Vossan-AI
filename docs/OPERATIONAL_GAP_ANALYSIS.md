# Vossan AI — Operational Gap Analysis

**Date:** 2026-12-02
**Purpose:** Separate existing operational capabilities from procedures that require actual operator capability.
**Status:** CAPABILITIES DOCUMENTED — OPERATIONS NOT VERIFIED.

---

## 1. Existing Capabilities (Evidence-Based)

### Account Deletion
- **Status**: `partial`
- **Evidence**: `authService.ts:1415-1558` deletion receipt, cloud data removal, session/device revocation; `premiumRoutes.ts:712` DELETE `/api/account` with confirmation; `AccountSecurityPanel.tsx` UI.
- **Gap**: Delayed backup/object purge is scheduled by metadata only; no executor or verification.
- **Fix**: Add idempotent delayed-cleanup executor with audit events and receipt status updates; add authenticated deletion-status/readback endpoint; add tests for delayed-cleanup completion/failure.

### Data Export
- **Status**: `implemented` (backend) / `partial` (ops)
- **Evidence**: `authService.ts:1176` exportCloudAccountData; `premiumRoutes.ts:679` GET `/api/account/export`; UI present.
- **Gap**: No explicit export schema/version manifest or completeness tests; no rate-limit/audit event.
- **Fix**: Add export schema/version manifest and completeness/redaction tests; add rate-limit/audit event if missing; document exact included/excluded data.

### Backup and Restore
- **Status**: `partial`
- **Evidence**: `backupService.ts` create/list/get/delete with 2 MiB cap, SHA-256 checksum, integrity check on fetch; `premiumRoutes.ts:842,846,881,908` endpoints.
- **Gap**: No restore-apply endpoint; no R2 binding/cron/scheduled purge; no recovery drill automation.
- **Fix**: Add authenticated restore-apply flow with explicit confirmation, dry-run/conflict/epoch checks, and audit logging; add backup purge job for deletion receipts; add non-prod recovery drill script.

### Session Revocation
- **Status**: `implemented`
- **Evidence**: `authService.ts:796,822` list/revoke all other sessions; `premiumRoutes.ts:634` routes; UI present.
- **Gap**: No per-session revoke endpoint/UI; no clearer audit timestamps/device labels; no tests for current-session preservation.
- **Fix**: Add per-session revoke endpoint/UI if needed; expose clearer audit timestamps/device labels; add tests for current-session preservation and revoked-session auth rejection.

### Premium Cancellation and Downgrade
- **Status**: `partial`
- **Evidence**: `billingService.ts:352` Stripe portal; `:499-740` webhook verification, deduplication, cancel-at-period-end; `premiumRoutes.ts:745,748,757` routes.
- **Gap**: No explicit UI for `cancel_at_period_end`/`past_due`/period-end access; no webhook processing status observability or reconciliation-safe admin diagnostics.
- **Fix**: Add explicit UI for subscription states; add webhook processing status observability and reconciliation-safe admin diagnostics (no secrets). No pricing/entitlement policy change.

### Billing Webhook Failure Handling
- **Status**: `partial`
- **Evidence**: `billingService.ts:499-740` signature/idempotency/duplicate handling via `payment_webhook_events`; `premiumRoutes.ts:195` POST webhook.
- **Gap**: No dead-letter queue, alert sink, or operator retry dashboard.
- **Fix**: Add structured webhook failure metrics/categories and alert hook behind env config; add review/dead-letter table or durable processing-attempt log; add replay-safe operator tooling only with strict auth/audit.

### Sync Failure Recovery
- **Status**: `partial`
- **Evidence**: `syncEngine.ts` retry-exhausted/manual resume, epoch recovery, clean-pull recovery; `userSyncCoordinatorDO.ts` alarm reconciliation, stale in-flight handling, reserve/confirm idempotency.
- **Gap**: No user-visible sync recovery diagnostics; no structured metrics/logs for `retry_exhausted`, stale in-flight reconciliation, epoch recovery; no operator-safe health endpoint with redaction.
- **Fix**: Expose user-visible sync recovery diagnostics and stuck-mutation export; add structured metrics/logs for retry_exhausted, stale in-flight reconciliation, epoch recovery; add operator-safe health endpoint with redaction.

### Error Monitoring
- **Status**: `partial`
- **Evidence**: `worker.ts` uses `emitSafeAuditLog`; `wrangler.worker.jsonc` enables observability.
- **Gap**: No external alerting/Sentry/Datadog/OpenTelemetry/alert integration.
- **Fix**: Add configurable external error/alert sink with redaction and env-gated enablement; standardize error categories/correlation IDs in responses/logs; document only configured/verified sinks.

### Incident Investigation
- **Status**: `documentation-only`
- **Evidence**: Audit/logging primitives exist; no verified incident tooling, on-call ownership, or query/runbook workflow.
- **Gap**: No request/correlation IDs consistently; no structured audit query/export paths; no runbooks mapped to actual endpoints/tables.
- **Fix**: Add request/correlation IDs consistently; add structured audit query/export paths; add runbooks mapped to actual endpoints/tables. Staffing/escalation/on-call remain owner/operational decisions.

### Data Retention and Deletion
- **Status**: `partial`
- **Evidence**: `authService.ts` cleanup/retention helpers for sessions/challenges/quotas/sync tombstones/audit logs; deletion flow schedules backup purge.
- **Gap**: No `scheduled`/cron handler; no R2/object purge path; no retention-policy verification.
- **Fix**: Implement scheduled/triggered retention and backup-purge executor with idempotent receipts and audit logs; expose deletion/retention job status for operators.

### Backup Recovery
- **Status**: `partial`
- **Evidence**: `backupService.ts:306` getCloudBackupForRestore verifies checksum; `:329` delete exists.
- **Gap**: No restore-apply endpoint; no recovery drill automation/runbook; no RPO/RTO evidence.
- **Fix**: Add restore-apply API/workflow with explicit confirmations and compatibility checks; add non-prod recovery drill procedure/script and audit logging. Owner must validate RPO/RTO/support process.

### Support Handling
- **Status**: `documentation-only`
- **Evidence**: `PublicPages.tsx` and `LegalFooter.tsx` mailto links; no `/api/support`, ticketing, inbox workflow, SLA, or operator tooling.
- **Gap**: No guaranteed response workflow, ticket tracking, or authenticated support handling.
- **Fix**: Only with explicit product/privacy approval, add minimal support-request intake with redaction, rate limits, CSRF/auth as appropriate, and audit trail. Otherwise keep as owner/operational blocker.

---

## 2. Cross-Cutting Gaps

- **Observability/config**: `wrangler.worker.jsonc` enables Workers observability, but no external alerting/Sentry/Datadog/OTel wiring found.
- **No scheduled maintenance path**: No `scheduled` handler/cron config; delayed deletion/retention/backup purge needs an explicit executor.
- **Capability vs readiness**: Several backend capabilities exist, but `docs/OPERATIONAL_READINESS.md` and `docs/RELEASE_BLOCKER_REGISTER.md` correctly require owner/legal/ops verification before release.

---

## 3. Conclusion

**Operational Readiness:** NOT READY

Procedures are documented, but there is no evidence that the actual operator has staffed support, legal escalation, incident response, monitoring, rights-request handling, billing support, production access control, or tested recovery capability. These are release blockers and must not be inferred from documentation alone.
