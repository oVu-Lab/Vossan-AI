# Vossan AI — Production Verification Checklist

**Date:** 2026-12-04 CST
**Status:** CHECKLIST UPDATED — EXECUTION REQUIRES AUTHORIZED OPERATOR
**Related blockers:** P0-9, P1-2, P1-20, P1-21, P1-22, P1-23
**Release status:** **NOT READY — DO NOT DEPLOY**

## Purpose and standing constraints

This checklist updates and supplements `docs/PRODUCTION_VERIFICATION_PLAN.md` (which holds
the detailed per-section method) and `docs/PRODUCTION_DEPLOYMENT_READINESS.md` (which holds
the local declared-configuration result). This file is the execution-facing view for an
authorized operator and adds environment separation, migration review, backup/restore,
monitoring/rollback, and post-deployment smoke tests.

**Constraints that apply to every item below:**

- No deployment, staging, remote migration, or production data change may be performed from
  this checklist. Verification is read-only unless the owner separately authorizes an
  action.
- Confirm **presence** of secrets only. Never record, copy, or echo a secret value.
- Any check that cannot be performed safely is recorded as BLOCKED, not skipped.
- Local declared configuration already passes, per
  `docs/PRODUCTION_DEPLOYMENT_READINESS.md`. That validates the template — **deployed
  runtime remains NOT VERIFIED.**

## 1. Authorization gate (must complete before anything else)

| # | Requirement | Status |
|---|---|---|
| 1.1 | Explicit written owner authorization to verify production | ☐ |
| 1.2 | Named operator with individual credentials, no shared login | ☐ |
| 1.3 | Confirmed verification window and timezone | ☐ |
| 1.4 | Named rollback contact reachable during the window | ☐ |
| 1.5 | Environment to be verified is identified explicitly (production vs preview) | ☐ |
| 1.6 | Non-production environment identified for destructive tests | ☐ |

If 1.1 is not complete, stop. Nothing below may proceed.

## 2. Environment separation

| # | Check | Method | Result |
|---|---|---|---|
| 2.1 | Production and preview variables are not shared or copied across | Inspect per-environment | ☐ |
| 2.2 | Production `ENVIRONMENT` is `production` (`wrangler.worker.jsonc:205`) | Inspect deployed variable | ☐ |
| 2.3 | Preview `ENVIRONMENT` is `preview` and origin is the preview host | Inspect deployed variable | ☐ |
| 2.4 | Production `ALLOWED_ORIGINS` is the intended live domain, not a placeholder | Inspect deployed variable | ☐ |
| 2.5 | Preview origins are branch-host specific, not production | Inspect deployed variable | ☐ |
| 2.6 | No production secret exists in any non-production environment | Inspect per-environment | ☐ |
| 2.7 | Local/dev values are absent from production | Inspect deployed variable | ☐ |

Expected local reference values: production `ALLOWED_ORIGINS` is `https://vossan-ai.pages.dev`
(`wrangler.worker.jsonc:207`). **Confirm this is the intended live domain before verifying**
— if the real domain differs, the deployed value is wrong and verification must stop.

## 3. Bindings and secrets

| # | Check | Method |
|---|---|---|
| 3.1 | `MERIDIAN_DB` D1 binding present and targets the intended database | Inspect bindings |
| 3.2 | Three Durable Object bindings bound: `SESSION_COORDINATOR`, `GLOBAL_QUOTA_COORDINATOR`, `USER_SYNC_COORDINATOR` | Inspect bindings |
| 3.3 | Three rate-limit KV namespaces bound: `EDGE_AUTH_TEST_RATE_LIMITER`, `EDGE_API_RATE_LIMITER`, `EDGE_AI_RATE_LIMITER` | Inspect bindings |
| 3.4 | Pages `MERIDIAN_API` service binding targets the production Worker | Inspect Pages bindings |
| 3.5 | `REQUIRE_STRICT_CSRF_TOKEN` is `true` in production | Inspect deployed variable |
| 3.6 | `TURNSTILE_ENABLED` `true`, `TURNSTILE_FAIL_MODE` `closed`, `VERIFY_CUSTOM_DNS_VIA_DOH` `true` | Inspect deployed variables |
| 3.7 | `SESSION_ENCRYPTION_KEY` present (presence only) | Inspect |
| 3.8 | `CSRF_SIGNING_SECRET` present (presence only) | Inspect |
| 3.9 | `TURNSTILE_SECRET_KEY` present (presence only) | Inspect |
| 3.10 | `GEMINI_API_KEY` present only if the server proxy path is in use | Inspect |
| 3.11 | No secret value appears in any log, response, or dashboard preview | Inspect logs/output |

Stop condition: any missing secret or binding, or any secret appearing in output.

## 4. D1 migration review

| # | Check | Method |
|---|---|---|
| 4.1 | Applied migration set is identified without executing a migration | Read-only inspection |
| 4.2 | Applied migrations cover `0001` through `0008` in order | Compare to `migrations/` |
| 4.3 | No applied migration is unknown to the repository | Compare to `migrations/` |
| 4.4 | Schema differences from local are recorded and explained | Inspect schema |
| 4.5 | Migration state is recorded with the verification date and operator | Record evidence |

**Documentation defect to correct before relying on the old plan:**
`docs/PRODUCTION_VERIFICATION_PLAN.md:68` says the expected schema version is 7. The
repository contains **8** migrations, `0001_premium_initial_schema.sql` through
`0008_billing_and_cloud_backups.sql`, and
`docs/PRODUCTION_DEPLOYMENT_READINESS.md` already records 0001–0008. Verify against **8**.
This is a doc inconsistency, not an application change — the migration files themselves are
correct. **No remote migration may be executed from this checklist.**

## 5. Authentication, CSRF, and CORS behavior on the deployed Worker

| # | Check | Method |
|---|---|---|
| 5.1 | Health endpoint responds as expected | Request health route |
| 5.2 | Mutating request without CSRF token is rejected (403) | Send request |
| 5.3 | Mutating request with valid CSRF token is accepted | Send request |
| 5.4 | Request from a disallowed origin is rejected | Send request |
| 5.5 | Session cookie attributes: `HttpOnly`, `Secure`, `SameSite` | Inspect `Set-Cookie` |
| 5.6 | Turnstile token for the wrong hostname is rejected | Send request |
| 5.7 | Error responses are redacted with no secrets, stack traces, or provider payloads | Inspect response bodies |
| 5.8 | Security headers present: CSP, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Strict-Transport-Security`, `Permissions-Policy` | Inspect headers |

Use a non-production test account. Do not authenticate with production personal accounts
for negative CSRF and origin tests.

## 6. Advertising posture (verification only)

| # | Check | Method |
|---|---|---|
| 6.1 | Ads remain disabled in the deployed build | Inspect built output |
| 6.2 | Zero advertising network requests observed | Monitor network |
| 6.3 | No ad slot markup rendered | Inspect DOM |

Ads must remain disabled. This section confirms posture; it does not authorize activation.

## 7. Live billing (only with owner authorization)

| # | Check | Method |
|---|---|---|
| 7.1 | Owner authorization recorded, and P0-7 terms approved | Record evidence |
| 7.2 | Webhook endpoint URL matches the production domain | Stripe dashboard, read-only |
| 7.3 | Webhook signing secret is set (presence only) | Stripe dashboard |
| 7.4 | A controlled checkout completes in the non-production test flow | Test-mode flow |
| 7.5 | Signed webhook process is accepted and idempotent | Fixture or test-mode event |
| 7.6 | Unsigned or wrongly signed webhook is rejected | Negative test |
| 7.7 | Entitlement state changes are reflected correctly | Inspect with test account |
| 7.8 | Billing Portal reachable for cancellation | Test-mode flow |
| 7.9 | No live-mode charge made without explicit authorization | Record |

Prefer Stripe test mode throughout. A live-mode charge requires an explicit owner decision
and complete terms — it is not a routine verification step.

## 8. Live AI providers

| # | Check | Method |
|---|---|---|
| 8.1 | Real key validity confirmed through the normal flow | Authorized call |
| 8.2 | Model availability confirmed | Authorized call |
| 8.3 | Quota behavior observed without running paid campaigns | Authorized call |
| 8.4 | Streaming behavior observed | Authorized call |
| 8.5 | Invalid or unverified provider key is rejected | Negative test |
| 8.6 | Custom provider fail-closed behavior confirmed | Negative test |
| 8.7 | Eligibility and disclosure gates still enforced | Confirm gates present |
| 8.8 | Provider eligibility restrictions not bypassed | Confirm |

All current AI Coach and Gemini evidence is mock-based
(`docs/archive/AI_COACH_LIFECYCLE_E2E_REPORT.md`, `docs/archive/FINAL_RELEASE_GATE_REPORT.md`). Verification
must go **through** the eligibility gates, never around them.

## 9. Backup, restore, and recovery

| # | Check | Method |
|---|---|---|
| 9.1 | Backup configuration and any R2 binding state identified | Inspect |
| 9.2 | Backup integrity (checksum, ownership, isolation) confirmed on a test artifact | Inspect |
| 9.3 | Restore-apply drill executed in the authorized environment | Controlled drill |
| 9.4 | Recovery outcome matches the approved RPO/RTO targets | Record |
| 9.5 | Rollback path demonstrated and timed | Drill |
| 9.6 | Rollback evidence recorded with duration and outcome | Record |

Requires owner-approved targets first (P1-19) and P1-18 access controls. Related PARTIAL
items are P1-13 (deletion/retention executor) and P1-17 (backup/restore).

## 10. Monitoring, observability, and rollback readiness

| # | Check | Method |
|---|---|---|
| 10.1 | Worker logs reachable by the named incident owner | Inspect |
| 10.2 | Error categories and request IDs visible without sensitive payloads | Inspect |
| 10.3 | Webhook/billing retry visibility exists or is recorded as absent | Inspect |
| 10.4 | Alerting path defined and routable to the incident owner | Record |
| 10.5 | Durable Object and D1 health observable | Inspect |
| 10.6 | Rollback contact and procedure confirmed current | Record |
| 10.7 | Post-deployment review timebooked | Record |

Absence of a monitoring capability is a finding, not a pass. Record it.

## 11. Post-deployment smoke tests (after any authorized deploy)

| # | Check | Method |
|---|---|---|
| 11.1 | Welcome route loads | Request |
| 11.2 | Public legal routes load and render content | Request |
| 11.3 | Auth flow: register/confirm/login with a test account | Flow |
| 11.4 | Local workspace create, edit, persist | Flow |
| 11.5 | AI Coach connect and disclose (test key) | Flow |
| 11.6 | Coach stream and stop | Flow |
| 11.7 | Export produces manifest with counts | Flow |
| 11.8 | Deletion with durable receipt | Flow |
| 11.9 | Sync on/off and entitlement isolation (test account) | Flow |
| 11.10 | Offline reload of cached workspace | Flow |
| 11.11 | No console errors on primary routes | Inspect |
| 11.12 | Zero advertising requests | Monitor network |

## 12. Stop conditions

Stop immediately and report if any of the following occur:

- A required secret or binding is missing.
- Applied migrations do not match `migrations/0001` through `0008`.
- Strict CSRF, CORS, or Turnstile behaves differently from the declared configuration.
- A secret value appears in a log, response, or dashboard.
- Live billing or live provider calls cannot be safely isolated.
- No approved rollback path or no named operator.
- The production domain differs from `https://vossan-ai.pages.dev` and config was not
  updated.

## 13. Evidence and closure

Record for every line: result, timestamp, operator identity, and a non-secret evidence
reference. Closure requires dated evidence for P0-9, P1-2, P1-20, P1-21, P1-22, and P1-23.

**No release readiness claim may be made from this checklist alone.** The full gate in
`docs/archive/FINAL_RELEASE_GATE_REPORT.md` must be re-run after production evidence is collected.
