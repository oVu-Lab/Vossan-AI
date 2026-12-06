# CSRF Browser E2E Verification Report

**Date:** 2026-12-02  
**Project:** `/Users/julian/Projects/Vossan-AI`  
**Scope:** Dedicated local browser-level verification of the CSRF implementation.  
**Release status:** **NOT READY — DO NOT DEPLOY**

## 1. Executive summary

Browser E2E verification was completed locally. The CSRF browser suite produced **33 PASS / 0 FAIL / 0 NOT RUN** checks across registration/login, session renewal, strict CSRF enforcement, representative Premium operations, session isolation, webhook compatibility, and real client token capture/replay.

This result does **not** clear the release gate. Production runtime verification, legal/business blockers, operational readiness blockers, and other items in `docs/RELEASE_BLOCKER_REGISTER.md` remain unresolved. No deployment, remote migration, production access, live Stripe operation, or production data change was performed.

## 2. Browser and test environment

- Browser: Playwright `playwright-core` Chromium, headless, version `159.0.8154.6` in the final passing run.
- Frontend: production Vite build from `dist/`, served under the synthetic HTTPS origin `https://vossan.test` via Playwright route interception.
- Backend: real `createMeridianWorkerHandler()` invoked in-process for `/api/*` requests.
- CSRF mode: strict, `REQUIRE_STRICT_CSRF_TOKEN=true`.
- CSRF signing secret: local test secret only; never included in this report or evidence.
- Storage: isolated browser contexts with real browser cookie jars; in-memory SQLite D1 adapter and in-memory sync coordinator.
- Advertising: disabled posture retained; no ad requests were asserted or enabled.
- Payment: no live Stripe calls; webhook compatibility used a local unsigned fixture to prove signature verification, not CSRF, rejects the request.
- Service workers: deterministically disabled by the harness for repeatability.

### Isolation

Separate Playwright browser contexts were used for User A and User B. Cookies and CSRF state were not shared between contexts. The main verification context was also cleared between independent scenarios to avoid token/session leakage.

## 3. Test fixtures

All accounts were generated at runtime with unique `*.example.invalid` email addresses and an in-repo test password. No real user data, session cookies, CSRF tokens, API keys, or passwords are included in the evidence file, screenshots, or this report.

Fixture categories:

- Registration/login user
- Session-renewal user
- CSRF-enforcement user
- Premium-operations user
- Isolation User A and User B
- Real-client integration user

## 4. Scenario results

| Scenario | Status | Expected | Actual |
|---|---|---|---|
| A. Registration and Login | PASS | Safe request issues token; registration/login establish bound sessions; authenticated state change succeeds | `GET /api/ai/health` 200 with token; `POST /api/auth/register` 201; `POST /api/auth/login` 200; `POST /api/auth/devices` 200 |
| B. Session Renewal | PASS | Refresh works; concurrent requests work; old token rejected; normal requests continue | `GET /api/ai/config` 200; concurrent GETs 200/200; old token `POST /api/auth/devices` 403; later GET 200 |
| C. CSRF Enforcement | PASS | Valid token succeeds; missing/invalid/cross-session/invalid-Origin/invalid-Referer rejected; reads work; no retry loop | Valid POST 200; missing/invalid/cross-session/invalid-Origin/invalid-Referer POSTs 403; read GET 200; three failed posts returned quickly |
| D. Premium Operations | PASS | Representative authenticated endpoints work under strict CSRF | Entitlements 200; billing config 200; device registration 200; sync push 400 from payload validation after CSRF passed; sync pull 403 from device/auth validation after CSRF passed; backup 400 from payload validation after CSRF passed |
| E. Session Isolation | PASS | Cross-user tokens rejected; switching/logout/revocation invalidates cached state | Both cross-user POSTs 403; post-switch and post-logout POSTs 403 |
| F. Webhook Compatibility | PASS | Browser CSRF is not applied to signed webhook route; signature verification remains required | `POST /api/billing/webhook` without signature returned 401, proving signature verification rejected it before application handling |
| G. Real Client Capture/Replay | PASS | Bundled real `csrfTokenStore` and `HttpPremiumBackendAdapter` capture and replay token automatically | Safe GET captured token; adapter registration 201; token generation increased; entitlements GET 200 |

The C1 valid-token result is labeled with a redacted harness placeholder in the raw evidence JSON due to the repository's automatic secret-label substitution. Its recorded status is `PASS` with HTTP 200; the source check is the C1 valid-token-success assertion. This is an evidence-label artifact only; no token or secret value is present.

## 5. Console errors and failed requests

- Browser console errors captured by the harness: none that invalidated a scenario.
- Worker audit logs recorded expected 403s for `missing_csrf_token`, `invalid_csrf_token`, `cors_origin_rejected`, and `referer_not_allowed`.
- Expected non-2xx application outcomes were caused by strict rejection or payload/device validation, not by accidental CSRF bypass:
  - 403: CSRF/origin/referer or session invalidation cases.
  - 400: sync push/backup payload validation after CSRF passed.
  - 401: unsigned local webhook fixture rejected by signature verification.
- No infinite retry behavior was observed; three consecutive failed requests completed in milliseconds.

## 6. Implementation inspected before testing

The browser scenarios were designed after inspecting the implementation, not solely from documentation:

- `src/server/security/corsAndCsrf.ts`: strict token validation, session binding, Origin, `Sec-Fetch-Site`, and Referer checks.
- `src/server/cloudflare/worker.ts`: token issuance on JSON responses, CSRF check before route dispatch, and signed webhook bypass.
- `src/server/cloudflare/premiumRoutes.ts`: register/login session establishment and Premium route behavior.
- `src/infrastructure/security/csrfTokenStore.ts`: memory-only token state, generation counter, refresh coalescing, and clear behavior.
- `src/infrastructure/premium/httpPremiumBackend.ts`: token capture, replay, bounded retry, and logout invalidation.
- `src/infrastructure/ai/httpGeminiProvider.ts`: state-changing Worker-mediated request token headers.

## 7. Failures, root causes, and fixes

No production source fix was required. All failures encountered during this task were test-harness integration issues, categorized as follows:

- **Test infrastructure — token/session bootstrap:** direct handler requests did not persist `Set-Cookie` into the Playwright context. Fixed by issuing requests from browser `fetch()` and explicitly copying downstream `Set-Cookie` values into the isolated browser context.
- **Test infrastructure — endpoint paths:** initial checks used incorrect Premium route names. Corrected to real routes such as `/api/entitlements`, `/api/billing/config`, `/api/auth/devices`, `/api/sync/push`, `/api/sync/pull`, and `/api/backups`.
- **Test infrastructure — session binding:** some scenarios reused a token after registration had changed the session. Fixed by using the token reissued in the register/login response, matching the documented lifecycle.
- **Test infrastructure — browser forbidden headers:** browser `fetch()` does not permit directly overriding Origin/Referer. Fixed by translating explicit test markers at the Playwright route proxy into downstream Origin/Referer headers.
- **Test infrastructure — Durable Object stubs:** minimal stubs initially returned malformed snapshot responses. Fixed by returning the real `buildDefaultAnonymousSnapshot()` shape for snapshot requests.

These were harness fixes in `e2e/scenario-csrf.mjs`; CSRF enforcement was not weakened, no endpoint exemptions were added, and no Free/Premium policies changed.

## 8. Regression tests added

A new browser E2E regression script was added:

- `e2e/scenario-csrf.mjs`

It captures structured machine-readable evidence at:

- `e2e/screenshots/scenario-csrf-evidence.json`

The script includes explicit regression coverage for every required scenario plus a real client adapter integration scenario that loads the actual bundled `csrfTokenStore` and `HttpPremiumBackendAdapter` into the browser page.

## 9. Exact commands executed

### Browser E2E

```bash
node --import tsx e2e/scenario-csrf.mjs
```

Final result: **33/33 passed**.

### Required regression validation

```bash
npm test
npm run test:worker
npm run typecheck
npm run worker:config:check
npm run ads:config:check
npm run test:architecture
npm run build
```

Results:

| Command | Result |
|---|---|
| `npm test` | PASS — 540 tests, 78 suites, 0 failures |
| `npm run test:worker` | PASS — 108 tests, 19 suites, 0 failures |
| `npm run typecheck` | PASS |
| `npm run worker:config:check` | PASS — DEPLOY-READY configuration validation |
| `npm run ads:config:check` | PASS with existing fail-closed warning: publisher ID set, zero slot IDs |
| `npm run test:architecture` | PASS after sandbox rerun — 160 modules, 905 imports, 0 circular dependencies, 0 layer violations |
| `npm run build` | PASS with existing non-blocking Vite/rolldown config and chunk-size warnings |

`npm run test:architecture` initially failed inside the sandbox with `EPERM` while `tsx` created its IPC pipe. It was rerun successfully outside the sandbox. This matches the known environment limitation recorded in the CSRF recovery report and is not an application failure.

## 10. Limitations explicitly not covered

- Production Cloudflare runtime behavior and actual `CSRF_SIGNING_SECRET` presence were not verified.
- Real production D1 migration state and deployed bindings were not checked.
- No production, staging, or remote environment was accessed.
- No live Stripe checkout or live webhook was exercised.
- No physical mobile device or Safari/Firefox browser testing was performed.
- A full 15-minute real-time token epoch rollover was not waited out in the browser; stale-token rejection was exercised using reissued session tokens.
- Bearer-authenticated server clients were covered by existing unit tests, not browser authentication flows.

## 11. Final recommendation

Local browser CSRF verification is **PASS**. The implementation behaves correctly under strict CSRF enforcement in the local browser harness, including real cookie-backed sessions, isolated users, representative Premium endpoints, webhook bypass behavior, and automatic client token capture/replay.

The product remains **NOT READY — DO NOT DEPLOY** because unresolved release blockers remain, including production runtime verification and the legal/business/operational items in `docs/RELEASE_BLOCKER_REGISTER.md`. This report narrows only the browser CSRF verification gap; it does not authorize release.
