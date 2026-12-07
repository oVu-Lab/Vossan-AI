# CSRF Implementation Recovery Report

**Date:** 2026-12-02  
**Release status:** **NOT READY — DO NOT DEPLOY**  
**Implementation status:** PARTIAL — local code and tests pass; production verification remains BLOCKED.

## 1. Original problems discovered

- `src/infrastructure/ai/httpGeminiProvider.ts` contained duplicate `csrfHeaders()` helpers, an incorrect response-header literal, unused async helpers, and a partial fetch wrapper.
- `src/infrastructure/premium/httpPremiumBackend.ts` had incomplete token capture and no consistent refresh/invalidation behavior.
- A scratch `csrfTokenStore.ts` existed with competing token state and no tests.
- `corsAndCsrf.ts` had been partially modified with auth-session, epoch, and Referer logic but was internally inconsistent.
- `worker.ts` computed a CSRF token from a different session ID than the one placed in the cookie.
- `wrangler.worker.jsonc` still had `REQUIRE_STRICT_CSRF_TOKEN=false`.
- No dedicated CSRF integration or client-token tests existed.

## 2. Root causes

- Token issuance and token validation were designed around two different session identities (`meridian_ai_sid` vs `meridian_auth_sid`).
- Client token lifecycle was implemented ad hoc in individual providers rather than one shared manager.
- Strict mode was disabled because no complete client replay flow existed.
- New account sessions created by register/login did not receive a token bound to the new session.
- Token state had no explicit generation counter, refresh coalescing, or logout invalidation.

## 3. Files changed

### Source

- `src/server/security/corsAndCsrf.ts`
- `src/server/cloudflare/worker.ts`
- `src/server/cloudflare/premiumRoutes.ts`
- `src/infrastructure/security/csrfTokenStore.ts`
- `src/infrastructure/ai/httpGeminiProvider.ts`
- `src/infrastructure/premium/httpPremiumBackend.ts`

### Configuration

- `wrangler.worker.jsonc`
- `package.json`

### Tests

- `src/server/security/csrfStrict.test.ts`
- `src/server/cloudflare/csrfWorkerIntegration.test.ts`
- `src/server/cloudflare/premiumBackend.test.ts`
- `src/infrastructure/security/csrfTokenStore.test.ts`
- `src/infrastructure/ai/httpGeminiCsrf.test.ts`
- `src/infrastructure/premium/httpPremiumCsrf.test.ts`

### Documentation

- `docs/CSRF_ARCHITECTURE.md`
- `docs/CSRF_TESTING.md`
- `docs/RELEASE_NOTES_CSRF.md`
- `docs/archive/CSRF_IMPLEMENTATION_RECOVERY_REPORT.md`

## 4. Client integration fixes

- Restored `httpGeminiProvider.ts` to a clean state and added deterministic token capture/replay for Worker-mediated `/api/ai/*` requests.
- Added a single in-memory CSRF manager with generation tracking, refresh coalescing, and `clearCsrfToken()`.
- Added `HttpPremiumBackendAdapter` token capture/replay and a bounded retry only when a state-changing request receives 403 after token generation changed.
- Logout clears cached token state.
- Tokens are never stored in IndexedDB/localStorage/sessionStorage, URLs, or logs.

## 5. Premium backend fixes

- Worker validates CSRF before Premium route dispatch.
- Authenticated requests bind tokens to `meridian_auth_sid`; anonymous AI requests bind tokens to `meridian_ai_sid`.
- Register/login responses issue a fresh token bound to the newly created auth session.
- Billing, sync, backup, device, account, community, and E2EE routes remain behind existing authorization checks.
- Webhook requests remain exempt from browser CSRF and retain Stripe signature verification.

## 6. Final security architecture

- HMAC-SHA256 tokens are generated with Web Crypto and bound to `sessionId:epoch`.
- Epoch is 15 minutes.
- Strict mode rejects state-changing browser requests without a valid token.
- Origin, `Sec-Fetch-Site`, and Referer checks remain active.
- Bearer-authenticated server clients bypass only browser CSRF tokens and still pass existing bearer authorization and CORS checks.
- Cookies remain `HttpOnly`, `SameSite=Lax`, and `Secure` on HTTPS.
- CORS remains exact-origin allowlist based.

## 7. New and updated tests

- Server helper tests cover valid, missing, invalid, malformed, cross-session, cross-origin, stale-epoch, Referer, read-only, and bearer cases.
- Worker integration test verifies safe token issuance and strict-mode enforcement.
- Premium backend test verifies register response token binding to the new auth session.
- Client tests verify token capture, attach, refresh, clear, and concurrent refresh behavior.
- Existing billing, sync, backup, session revocation, E2EE, and account lifecycle tests continue to pass.

## 8. Exact commands and results

| Command | Result |
|---|---|
| `node --import tsx --test src/server/security/csrfStrict.test.ts src/infrastructure/security/csrfTokenStore.test.ts` | PASS, 9 tests |
| `node --import tsx --test src/server/cloudflare/csrfWorkerIntegration.test.ts` | PASS, 1 test |
| `node --import tsx --test src/infrastructure/ai/httpGeminiCsrf.test.ts src/infrastructure/premium/httpPremiumCsrf.test.ts` | PASS, 2 tests |
| `npm test` | PASS, 540 tests, 78 suites, 0 failures |
| `npm run test:worker` | PASS, 108 tests, 19 suites, 0 failures |
| `npm run typecheck` | PASS |
| `npm run worker:config:check` | PASS (DEPLOY-READY configuration validation) |
| `npm run ads:config:check` | PASS with existing fail-closed warning: publisher ID set, zero slot IDs |
| `npm run test:architecture` | PASS, 160 modules, 905 imports, 0 circular dependencies, 0 layer violations |
| `npm run build` | PASS with non-blocking Vite/rolldown warnings |

The first `npm run test:architecture` attempt inside the sandbox failed with `EPERM` creating a `tsx` IPC pipe. It was rerun with escalated permissions and passed. This is an environment limitation, not an application test failure.

## 9. Remaining issues

- Production runtime CSRF behavior and `CSRF_SIGNING_SECRET` presence are BLOCKED pending authorized operator verification.
- Browser E2E with both clients and real cookies was NOT RUN.
- Token rotation across a real 15-minute browser session was NOT RUN.
- Legal, monetization, accessibility, operational, and production-verification blockers from the release register remain outside this CSRF task.

## 10. Final implementation status

| Area | Status |
|---|---|
| Client-side token capture and transport | PASS |
| `httpGeminiProvider.ts` repaired | PASS |
| Premium backend integration | PASS |
| Consistent CSRF enforcement in applicable paths | PASS (local tests) |
| Comprehensive tests | PARTIAL (automated local coverage complete; browser E2E NOT RUN) |
| Existing regressions | PASS |
| Documentation | PASS |
| Production security verification | BLOCKED |
| Release readiness | **NOT READY — DO NOT DEPLOY** |
