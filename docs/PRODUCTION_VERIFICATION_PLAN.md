# Vossan AI — Production Verification Plan

**Date:** 2026-12-02  
**Purpose:** Safe, authorized checklist for verifying production configuration, bindings, and runtime behavior without deploying or modifying production data.  
**Scope:** Production and preview environment verification only.  
**Status:** CHECKLIST CREATED — Execution requires authorized deployment access.

---

## Pre-Deployment Authorization

**Required Authorization:**
- [ ] Project owner or designated operator provides explicit approval
- [ ] Production deployment environment variables are documented
- [ ] Production secrets are available for verification (not committed)
- [ ] Production domain is known and accessible for testing
- [ ] Time window allocated for production verification

**Safety Constraints:**
- Do NOT execute remote migrations
- Do NOT modify production data
- Do NOT perform live Stripe operations
- Do NOT deploy to production
- Do NOT commit changes to production
- Do NOT expose secret values in reports or logs

---

## Production Configuration Verification

### Environment Variables

**Target Configuration (`wrangler.worker.jsonc`):**

| Variable | Expected Value | Verification Method |
|----------|----------------|---------------------|
| `ENVIRONMENT` | `production` | Inspect deployed environment variable |
| `ALLOWED_ORIGINS` | Exact production domain (e.g., `https://vossan-ai.com`) | Inspect deployed environment variable |
| `TURNSTILE_ENABLED` | `true` | Inspect deployed environment variable |
| `TURNSTILE_FAIL_MODE` | `closed` | Inspect deployed environment variable |
| `TURNSTILE_EXPECTED_HOSTNAME` | Production domain | Inspect deployed environment variable |
| `VERIFY_CUSTOM_DNS_VIA_DOH` | `true` | Inspect deployed environment variable |
| `REQUIRE_STRICT_CSRF_TOKEN` | `true` | Inspect deployed environment variable |
| `SESSION_ENCRYPTION_KEY` | **SECRET** (32+ random bytes) | Inspect deployed environment variable (do not expose) |
| `CSRF_SIGNING_SECRET` | **SECRET** (32+ random bytes) | Inspect deployed environment variable (do not expose) |
| `TURNSTILE_SECRET_KEY` | **SECRET** | Inspect deployed environment variable (do not expose) |
| `GEMINI_API_KEY` | **SECRET** (optional) | Inspect deployed environment variable (do not expose) |

**Verification Steps:**
1. Access Cloudflare Workers dashboard
2. Navigate to Worker environment
3. Inspect environment variables
4. Confirm production values match `.env.example` configuration
5. Confirm secrets are set (do not copy values)

### Database Bindings

**Target Configuration (`wrangler.worker.jsonc`):**

| Binding | Expected Value | Verification Method |
|---------|----------------|---------------------|
| `MERIDIAN_DB` | D1 database binding | Inspect deployed bindings |

**Verification Steps:**
1. Access Cloudflare D1 dashboard
2. Inspect database bindings
3. Confirm `MERIDIAN_DB` is bound to correct database
4. Confirm the applied D1 migration set matches the 8 ordered migration files in
   `migrations/` (0001 through 0008). The client Dexie schema version 7
   (`src/infrastructure/db/meridianDb.ts`, `APP_CONFIG.dbVersion`) is a separate
   client-side concept and is not the D1 migration count.

### Durable Object Bindings

**Target Configuration (`wrangler.worker.jsonc`):**

| Binding | Expected Value | Verification Method |
|---------|----------------|---------------------|
| `SESSION_COORDINATOR` | Durable Object binding | Inspect deployed bindings |
| `GLOBAL_QUOTA_COORDINATOR` | Durable Object binding | Inspect deployed bindings |
| `USER_SYNC_COORDINATOR` | Durable Object binding | Inspect deployed bindings |

**Verification Steps:**
1. Access Cloudflare Durable Objects dashboard
2. Inspect object bindings
3. Confirm all three coordinators are bound correctly
4. Verify object names match configuration

### Rate Limiting Bindings

**Target Configuration (`wrangler.worker.jsonc`):**

| Binding | Expected Value | Verification Method |
|---------|----------------|---------------------|
| `EDGE_AUTH_TEST_RATE_LIMITER` | KV namespace binding | Inspect deployed bindings |
| `EDGE_API_RATE_LIMITER` | KV namespace binding | Inspect deployed bindings |
| `EDGE_AI_RATE_LIMITER` | KV namespace binding | Inspect deployed bindings |

**Verification Steps:**
1. Access Cloudflare KV dashboard
2. Inspect namespace bindings
3. Confirm all rate limiting namespaces are bound

### Frontend Bindings

**Target Configuration (`wrangler.pages.jsonc`):**

| Binding | Expected Value | Verification Method |
|---------|----------------|---------------------|
| `MERIDIAN_API` | Worker binding | Inspect deployed bindings |

**Verification Steps:**
1. Access Cloudflare Pages dashboard
2. Inspect worker bindings
3. Confirm `MERIDIAN_API` is bound to Worker

---

## Preview Configuration Verification

**Target Configuration (`wrangler.jsonc`):**

| Variable | Expected Value | Verification Method |
|----------|----------------|---------------------|
| `PREVIEW_PREMIUM_FREE_FOR_ALL` | `true` | Inspect deployed environment variable |
| `ALLOWED_ORIGINS` | Preview domain (e.g., `https://preview.vossan-ai.com`) | Inspect deployed environment variable |

**Verification Steps:**
1. Access Cloudflare Pages preview environment
2. Inspect environment variables
3. Confirm preview configuration matches expected values
4. Test preview deployment is accessible

---

## Authentication Configuration Verification

### Session Cookies

**Target Configuration:**
- Cookie name: `meridian_ai_sid`
- Scope: `Path=/api/ai`
- Attributes: `HttpOnly`, `SameSite=Lax`, `Max-Age`, `Secure` on HTTPS
- Source: `src/server/security/corsAndCsrf.ts`

**Verification Steps:**
1. Access deployed Worker
2. Make authenticated request (if possible)
3. Inspect `Set-Cookie` header
4. Verify cookie attributes match configuration

### Premium Account Cookies

**Target Configuration:**
- Cookie name: `meridian_auth`
- Scope: `Path=/`
- Attributes: `HttpOnly`, `SameSite=Lax`, `Max-Age`, `Secure` on HTTPS
- Source: `src/server/cloudflare/authService.ts`

**Verification Steps:**
1. Access deployed Premium routes
2. Inspect `Set-Cookie` header
3. Verify cookie attributes match configuration

---

## Billing Configuration Verification

### Stripe Webhook Configuration

**Target Configuration:**
- Route: `POST /api/billing/webhook`
- Authentication: HMAC-SHA256 `Stripe-Signature` verification
- Exempt from browser CSRF checks
- Source: `src/server/cloudflare/premiumRoutes.ts`

**Verification Steps:**
1. Access Stripe dashboard
2. Inspect webhook configuration
3. Confirm webhook endpoint URL matches production domain
4. Verify webhook signing secret is set
5. Confirm webhook secret is not exposed in logs

**Note:** Do NOT test live Stripe webhook delivery. Use in-process signed webhook fixtures for testing.

---

## Provider Restrictions Verification

### Gemini Provider

**Target Configuration:**
- Provider type: `gemini`
- Eligibility: Provider-scoped confirmation required
- Fail-closed for unknown/unverified providers
- Source: `src/domain/eligibility.ts`, `src/infrastructure/ai/httpGeminiProvider.ts`

**Verification Steps:**
1. Access deployed Worker
2. Test with invalid or unverified Gemini API key
3. Verify rejection with appropriate error message
4. Confirm no data leakage or information disclosure

### Custom Provider

**Target Configuration:**
- Provider type: `custom`
- Eligibility: Provider-scoped confirmation required
- Fail-closed for unknown/unverified providers
- SSRF guard enforced
- Source: `src/domain/permissions.ts`, `src/server/security/ssrfGuard.ts`

**Verification Steps:**
1. Access deployed Worker
2. Test with invalid or unverified custom provider URL
3. Verify rejection with appropriate error message
4. Confirm SSRF guard prevents arbitrary URL access

---

## Advertising Configuration Verification

**Target Configuration:**
- Ads enabled: `false`
- No ad SDK requests in production
- Source: `src/domain/adContracts.ts`, `src/infrastructure/ads/adSenseRuntime.ts`

**Verification Steps:**
1. Access deployed Worker
2. Test application pages
3. Verify no ad SDK initialization requests
4. Confirm no ad requests are made
5. Verify `APP_CONFIG.ads.enabled` is `false`

**Note:** Ads E2E scenario confirms zero ad requests in development environment. Production verification requires deployment access.

---

## Sync and Backup Boundaries Verification

**Target Configuration:**
- Sync is account-scoped
- Premium sync requires verified entitlement
- Sensitive sync requires separate opt-in and E2EE
- Plaintext sensitive pushes rejected
- Source: `src/server/cloudflare/userSyncCoordinatorDO.ts`

**Verification Steps:**
1. Access deployed Worker
2. Test sync with non-entitled account
3. Verify sync access is denied
4. Test sync with plaintext sensitive data
5. Verify plaintext pushes are rejected
6. Test sync with E2EE data
7. Verify E2EE sync is allowed

---

## Security Headers Verification

**Target Configuration:**
- Content Security Policy (CSP)
- X-Content-Type-Options
- X-Frame-Options
- Referrer-Policy
- Strict-Transport-Security (HSTS)
- Permissions-Policy
- Source: `src/server/security/securityHeaders.ts`

**Verification Steps:**
1. Access deployed Worker
2. Inspect response headers for all `/api/` requests
3. Verify security headers are present
4. Verify headers are correctly configured
5. Check for header injection vulnerabilities

---

## CSRF Protection Verification

**Target Configuration:**
- `REQUIRE_STRICT_CSRF_TOKEN=true` in production
- Mutating requests require valid CSRF token
- Signed webhook route exempt from CSRF checks
- Source: `src/server/security/corsAndCsrf.ts`, `src/server/cloudflare/worker.ts`

**Verification Steps:**
1. Access deployed Worker
2. Make mutating request without CSRF token
3. Verify rejection with `403 AUTH_ERROR`
4. Make mutating request with valid CSRF token
5. Verify acceptance
6. Make signed Stripe webhook request
7. Verify acceptance (webhook exempt from CSRF checks)

**Note:** Testing requires valid session cookies and CSRF signing secret. Do NOT expose secrets in verification steps.

---

## Turnstile Verification

**Target Configuration:**
- `TURNSTILE_ENABLED=true`
- `TURNSTILE_FAIL_MODE=closed`
- `TURNSTILE_EXPECTED_HOSTNAME` set to production domain
- Source: `src/server/security/turnstile.ts`

**Verification Steps:**
1. Access deployed Worker
2. Test with valid Turnstile token
3. Verify acceptance
4. Test with invalid Turnstile token
5. Verify rejection
6. Test with Turnstile token for wrong hostname
7. Verify rejection

**Note:** Turnstile verification requires `TURNSTILE_SECRET_KEY` to be set. Do NOT expose secret in verification steps.

---

## Health Check Verification

**Target Configuration:**
- Route: `GET /api/ai/health`
- Returns provider status, configuration status, and readiness
- No authentication required
- Source: `src/server/cloudflare/worker.ts`

**Verification Steps:**
1. Access deployed Worker
2. Request `GET /api/ai/health`
3. Verify response status is `200 OK`
4. Verify response includes:
   - Provider type
   - Provider configured status
   - Provider connected status
   - Model information
   - Provider eligibility status
   - Provider policy version
5. Verify no sensitive data in response

---

## Configuration Endpoint Verification

**Target Configuration:**
- Route: `GET /api/ai/config`
- Returns current AI configuration snapshot
- No authentication required for anonymous requests
- Authentication required for authenticated requests
- Source: `src/server/cloudflare/worker.ts`

**Verification Steps:**
1. Access deployed Worker
2. Request `GET /api/ai/config` without authentication
3. Verify response status is `200 OK`
4. Verify response includes:
   - Provider type
   - Provider configuration status
   - Provider eligibility status
   - Provider policy version
5. Request `GET /api/ai/config` with valid session cookie
6. Verify response includes additional configuration details
7. Verify no sensitive data in response

---

## Error Handling Verification

**Target Configuration:**
- Appropriate error codes for different failure scenarios
- Error messages are user-friendly
- No sensitive data in error messages
- Audit logging for security-related errors
- Source: `src/server/cloudflare/worker.ts`, `src/server/security/securityHeaders.ts`

**Verification Steps:**
1. Access deployed Worker
2. Request invalid API endpoint
3. Verify response status is `404 Not Found`
4. Verify error message is user-friendly
5. Verify no sensitive data in error message
6. Verify audit log entry is created
7. Test with invalid authentication
8. Verify response status is `401 Unauthorized`
9. Verify error message is user-friendly
10. Verify no sensitive data in error message

---

## CORS Configuration Verification

**Target Configuration:**
- `ALLOWED_ORIGINS` set to production domain
- Same-origin requests allowed
- Cross-origin requests require explicit allowed origin
- Credentials allowed for allowed origins
- Source: `src/server/security/corsAndCsrf.ts`

**Verification Steps:**
1. Access deployed Worker
2. Request from same origin
3. Verify CORS headers are present
4. Verify `Access-Control-Allow-Origin` matches request origin
5. Request from allowed origin
6. Verify CORS headers are present
7. Verify `Access-Control-Allow-Origin` matches allowed origin
8. Request from disallowed origin
9. Verify CORS headers are present
10. Verify `Access-Control-Allow-Origin` is not set
11. Verify response status is `403 Forbidden`

---

## Production Runtime Verification Checklist

### Configuration Verification

- [ ] Environment variables match expected values
- [ ] Database bindings are correct
- [ ] Durable Object bindings are correct
- [ ] Rate limiting bindings are correct
- [ ] Frontend bindings are correct
- [ ] Preview configuration matches expected values
- [ ] Session cookie attributes match configuration
- [ ] Premium cookie attributes match configuration
- [ ] Stripe webhook configuration is correct
- [ ] Provider restrictions are enforced
- [ ] Advertising is disabled
- [ ] Sync and backup boundaries are enforced
- [ ] Security headers are present and correct
- [ ] CSRF protection is enabled
- [ ] Turnstile is configured correctly
- [ ] Health check endpoint is functional
- [ ] Configuration endpoint is functional
- [ ] Error handling is appropriate
- [ ] CORS configuration is correct

### Security Verification

- [ ] No secrets exposed in logs or responses
- [ ] Authentication is enforced where required
- [ ] Authorization is enforced where required
- [ ] CSRF protection is enabled
- [ ] Origin validation is enforced
- [ ] Provider restrictions are enforced
- [ ] SSRF guard is enforced
- [ ] Rate limiting is active
- [ ] Audit logging is configured
- [ ] Error messages are user-friendly
- [ ] No sensitive data in error messages
- [ ] No information disclosure vulnerabilities

### Functional Verification

- [ ] Health check returns correct status
- [ ] Configuration endpoint returns correct data
- [ ] Authentication flow works correctly
- [ ] Premium entitlement enforcement works correctly
- [ ] Sync and backup operations work correctly
- [ ] Error handling is appropriate for all scenarios
- [ ] CORS configuration is correct
- [ ] Webhook authentication works correctly

---

## Verification Execution

**Preparation:**
1. Gather deployment documentation
2. Collect production secrets (do not commit)
3. Document production domain and preview domain
4. Allocate time for verification

**Execution:**
1. Follow checklist in order
2. Document verification results
3. Capture screenshots or logs for evidence
4. Note any discrepancies
5. Report findings to project owner

**Reporting:**
1. Summarize verification results
2. Highlight any discrepancies or issues
3. Recommend actions for resolution
4. Provide final production readiness recommendation

---

## Post-Verification Actions

**If All Checks Pass:**
- Production deployment authorized
- Deploy to production
- Monitor closely for 24 hours
- Verify user feedback

**If Discrepancies Found:**
- Document discrepancies
- Prioritize critical issues
- Obtain owner approval for fixes
- Apply fixes
- Re-verify before deployment

**If Critical Issues Found:**
- Do NOT deploy to production
- Address critical issues immediately
- Obtain owner approval for deployment only after fixes

---

## Conclusion

**Production Verification Status:** CHECKLIST CREATED — EXECUTION REQUIRES AUTHORIZED DEPLOYMENT ACCESS.

All production configuration and runtime verification steps have been documented. Execution requires authorized access to the deployed production environment and production secrets. Verification results will determine whether production deployment is authorized.

**Release Decision:** PRODUCTION VERIFICATION REQUIREMENTS NOT MET — Cannot deploy without executing this verification checklist with authorized deployment access.

---

## Coverage Addendum — Final Release Readiness

All procedures in this document are **PRODUCTION-ONLY** unless explicitly marked “local”. No procedure in this plan was executed during this release-readiness phase. No staging, production, remote migration, live Stripe, or production-data operation was performed.

### Required Coverage Matrix

| Required area | Covered section | Status | Production-only? |
|---|---|---|---|
| Pre-deployment configuration review | Pre-Deployment Authorization; Production Configuration Verification | PARTIAL — checklist exists, execution pending | Yes |
| Authentication and CSRF verification | Authentication Configuration Verification; CSRF Protection Verification | PARTIAL — local E2E passes 33/33; remote pending | Yes |
| Worker and Durable Object health | Durable Object Bindings; Health Check Verification | PARTIAL — local tests pass; health endpoint check pending | Yes |
| D1 schema compatibility | Database Bindings | PARTIAL — local schema reviewed; remote migration state pending | Yes |
| Premium entitlement checks | Billing Configuration Verification; Sync and Backup Boundaries Verification | PARTIAL — source/tests pass; live posture pending | Yes |
| Sync and backup verification | Sync and Backup Boundaries Verification | PARTIAL — source/tests pass; recovery drill pending | Yes |
| Account deletion | New below | PARTIAL — in-product flow exists; purge verification pending | Yes |
| Monitoring and incident response | New below | BLOCKED — no verified external monitoring or staffed incident ownership | Yes |
| Backup and recovery | New below | PARTIAL — integrity check exists; restore-apply/recovery drill unverified | Yes |
| Rollback conditions | Post-Verification Actions | PARTIAL — high-level; exact rollback owner and command set pending | Yes |
| Explicit stop conditions | New below | PARTIAL — list defined below; owner must confirm authority | Yes |

### Account Deletion Verification — PRODUCTION-ONLY

1. Use a disposable authorized test account only. Do not use live user data.
2. Record the account ID, request ID, and timestamp without recording cookies, tokens, or secrets.
3. Confirm the in-product authenticated export works before deletion (`GET /api/account/export`).
4. Trigger authenticated deletion with explicit confirmation (`DELETE /api/account`).
5. Verify session and device revocation by attempting authenticated access with the deleted account’s credentials; access must fail.
6. Verify the deletion receipt and any documented delayed-cleanup status through the authorized internal path.
7. Confirm backup row cleanup status. Do not claim object/backup erasure unless the implemented cleanup path is verified.
8. Stop immediately if the deletion flow returns partial success without a receipt or if any secret appears in logs.

### Monitoring and Incident Response Verification — PRODUCTION-ONLY

1. Confirm Worker observability is enabled and log retention is approved by the owner.
2. Confirm the designated incident owner and escalation contact exist before enabling production traffic.
3. Trigger only a harmless, pre-approved test event that produces a structured audit log.
4. Verify the event can be located by request ID, route, category, and timestamp.
5. Verify no cookies, bearer tokens, API keys, passwords, recovery tokens, Stripe secrets, or webhook signatures appear in logs.
6. Execute the documented containment steps (session/device revocation, configuration access) against the test account only.
7. Record root cause, timeline, impact, actions, and restoration as a post-incident note.
8. If no owner, escalation path, or verified log access exists, stop; this is a release blocker.

### Backup and Recovery Verification — PRODUCTION-ONLY

1. Use a disposable authorized test account only.
2. Create an encrypted backup through the implemented backup endpoint.
3. Retrieve the backup in preview mode and verify checksum/integrity validation.
4. If a restore-apply path is implemented and authorized, dry-run restore against isolated test data.
5. Verify schema compatibility, conflict handling, and audit-log generation.
6. Do not restore into a live user account or production database state.
7. Record recovery evidence and any gaps. Do not claim RPO/RTO without an executed, measured drill.

### Rollback Conditions — PRODUCTION-ONLY

Roll back or halt release if any of the following occurs:

- Authentication, CSRF, Origin, or Referer enforcement fails.
- D1 migration/schema compatibility fails.
- Durable Object binding, alarm, or sync coordinator health fails.
- Premium entitlement enforcement or account isolation fails.
- Advertising requests are observed.
- New personal information collection appears.
- Secrets appear in logs, responses, or browser storage.
- Account deletion or export fails for the authorized test account.
- Billing webhook verification fails or duplicate events cause inconsistent entitlement state.
- No incident owner or verified log access is available.
- Any production data is changed without explicit authorization.

### Explicit Stop Conditions — PRODUCTION-ONLY

Stop verification immediately and do not deploy if:

1. The owner has not approved the monetization posture.
2. Qualified legal review is absent.
3. Production access is not explicitly authorized.
4. Any live Stripe operation is proposed without separate authorization.
5. Any remote migration is proposed.
6. Any procedure would modify production user data outside the disposable test account.
7. Any step requires inventing operator identity, contact information, support coverage, or monitoring capability.
8. The application is observed collecting prohibited new personal information.
