# Vossan AI — CSRF Security Review

**Date:** 2026-12-02  
**Scope:** Authentication model, session cookies, origin/CSRF validation, state-changing HTTP methods, cross-origin requests, CORS configuration, webhook exceptions, Premium billing/account operations, sync/backup endpoints, and error handling.  
**Status:** HISTORICAL — the findings below predate the completed strict-token recovery and are superseded by `docs/CSRF_ARCHITECTURE.md`, `docs/archive/CSRF_IMPLEMENTATION_RECOVERY_REPORT.md`, and `docs/archive/SECURITY_RELEASE_REASSESSMENT.md`. `REQUIRE_STRICT_CSRF_TOKEN` is now `true` in all Wrangler environments and the browser E2E passes 33/33. Production runtime verification remains BLOCKED.

> Recovery update: `REQUIRE_STRICT_CSRF_TOKEN` is now `true` in all Wrangler environments. A shared in-memory client token manager captures, stores, and replays `x-meridian-csrf-token`; tokens are bound to the active auth/AI session and a 15-minute epoch. The historical findings below remain useful background but no longer describe the final configuration. Finding 1 is RESOLVED locally; Finding 2 remains BLOCKED pending authorized production verification.

---

## 1. Executive Summary

CSRF defenses are enforced at the server boundary in the Cloudflare Worker before Premium-route dispatch, Durable Object access, and session creation. Mutating requests are checked against same-origin and configured allowed origins, `Sec-Fetch-Site`, a signed CSRF token when supplied, and compatibility headers when strict token mode is disabled. Session cookies are `HttpOnly`, `SameSite=Lax`, and `Secure` on HTTPS. Signed Stripe webhooks are intentionally exempt from browser CSRF checks and verified separately by `Stripe-Signature`.

No confirmed CSRF exploit was found under current browser cookie semantics. `SameSite=Lax` cookies are not attached to ordinary cross-site POST/fetch requests, and cross-origin JavaScript is blocked from reading or setting custom CSRF headers without CORS approval. The remaining hardening gap is that `REQUIRE_STRICT_CSRF_TOKEN=false` means an allowed `Origin` header can satisfy the server check without a per-session token. This is not a confirmed exploit by itself, but it makes server-side defense depend on browser cookie behavior. No configuration or code change was made because enabling strict mode without a client-side token flow could break all mutating requests.

---

## 2. Authentication Model

### Anonymous / AI Session Cookie
- Cookie: `meridian_ai_sid`
- Scope: `Path=/api/ai`
- Attributes: `HttpOnly`, `SameSite=Lax`, `Max-Age`, `Secure` on HTTPS
- Source: `src/server/security/corsAndCsrf.ts`
- CSRF token can be bound to this session ID and signed with `CSRF_SIGNING_SECRET`

### Premium Account Session Cookie
- Cookie: `meridian_auth`
- Scope: `Path=/`
- Attributes: `HttpOnly`, `SameSite=Lax`, `Max-Age`, `Secure` on HTTPS
- Source: `src/server/cloudflare/authService.ts`
- Bearer token authorization is also accepted for API clients

### Webhook Authentication
- Route: `POST /api/billing/webhook`
- Bypasses browser CSRF checks because it is server-to-server
- Verifies Stripe signature via HMAC-SHA256
- Source: `src/server/cloudflare/premiumRoutes.ts`

---

## 3. Server Boundary Enforcement

### Worker Entry Point
CSRF verification occurs in `src/server/cloudflare/worker.ts` before:
- Premium API route dispatch
- Known AI route dispatch
- Durable Object access
- Session creation

The only exception is `POST /api/billing/webhook`.

### CORS Evaluation
Implemented in `evaluateCors()`:
- Requests without `Origin` are allowed by CORS evaluation and rely on CSRF checks for state-changing methods.
- Requests with `Origin` must be same-origin or in `ALLOWED_ORIGINS`.
- Disallowed origins receive `403`.
- `Vary: Origin` is set.
- Credentials are allowed only for accepted origins.

### CSRF and Origin Verification
Implemented in `verifyCsrfAndOrigin()`:
- `GET`, `HEAD`, and `OPTIONS` are exempt.
- For mutating methods:
  - Rejects disallowed `Origin`.
  - Rejects `Sec-Fetch-Site: cross-site` without `Origin`.
  - Verifies signed `X-Meridian-CSRF-Token` when present.
  - In strict mode, requires a valid CSRF token.
  - In compatibility mode, accepts `X-Meridian-AI-Request: 1` or an allowed `Origin`.

### Referer Validation
No explicit `Referer` validation is used. This is acceptable because:
- `Origin` is the primary browser signal for CORS/CSRF-sensitive requests.
- `Sec-Fetch-Site` provides an additional cross-site signal.
- `Referer` is frequently stripped for privacy and is not a reliable primary control.

---

## 4. CSRF Token Handling

### Token Issuance
- Generated as an HMAC over the session ID using `CSRF_SIGNING_SECRET`
- Returned in `X-Meridian-CSRF-Token` by `maybeIssueCsrfHeader()`
- Source: `src/server/security/corsAndCsrf.ts`, `src/server/security/cryptoUtils.ts`

### Token Verification
- Header: `X-Meridian-CSRF-Token`
- Token must verify against the request session ID and signing secret
- Invalid tokens return `403 invalid_csrf_token`
- Strict mode missing token returns `403 missing_csrf_token`

### Current Configuration
`wrangler.worker.jsonc` currently sets:

```jsonc
"REQUIRE_STRICT_CSRF_TOKEN": "false"
```

in root, preview, and production environments.

No source or configuration change was made. Browser clients use `X-Meridian-AI-Request: 1`; no client-side code was found that reads `X-Meridian-CSRF-Token` and sends it on mutating requests. Turning strict mode on now would require a client token flow and retest.

---

## 5. Route Coverage

### Covered Routes
All `/api/` requests except the signed webhook route pass through CORS/CSRF verification, including:
- AI configuration, quota, eligibility, test connection, decision, generation, and chat streaming
- Authentication, profile, sessions, devices, entitlement, E2EE keys
- Billing checkout and portal
- Sync and backup
- Community and leaderboard
- Account export and deletion

### Webhook Exception
`POST /api/billing/webhook` is exempt from browser CSRF checks and authenticated with Stripe signature verification. This exception is appropriate because the route is not cookie-authenticated.

---

## 6. Findings

### Finding 1 — Compatibility mode relaxes server-side CSRF requirement (P1, OPEN)

**Severity:** P1 hardening gap  
**Affected routes:** All state-changing API routes except `POST /api/billing/webhook`.

**Evidence:**
- `REQUIRE_STRICT_CSRF_TOKEN=false` in `wrangler.worker.jsonc`
- `verifyCsrfAndOrigin()` accepts an allowed `Origin` or `X-Meridian-AI-Request: 1` when no token is supplied
- Existing test `securityPolicy.test.ts` confirms disallowed origin rejection and general CSRF logic, but does not establish strict-mode production behavior

**Attack surface:**
- A browser cross-site request with cookies would be limited by `SameSite=Lax`.
- Cross-origin JavaScript cannot set custom headers for a non-simple request without CORS approval.
- If a future client or browser behavior change causes cookies to be attached with an allowed origin and no token, compatibility mode would rely on header/origin checks rather than a session-bound token.

**Conclusion:** No confirmed exploit under current controls, but strict mode is the stronger posture.

**Required owner decision:**
- Keep compatibility mode and document the reliance on `SameSite=Lax`, `Origin`, and custom-header requirements, or
- Implement client-side CSRF token capture and replay, set `REQUIRE_STRICT_CSRF_TOKEN=true`, and retest all mutating routes.

**Status:** NEEDS OWNER DECISION.

---

### Finding 2 — Production runtime CSRF behavior unverified (P1, OPEN)

**Evidence:**
- Local config and tests only
- Deployed environment variable values, secret presence, and live browser behavior were not checked

**Required verification:**
- Deployed `REQUIRE_STRICT_CSRF_TOKEN` value
- `CSRF_SIGNING_SECRET` presence
- `X-Meridian-CSRF-Token` response behavior
- Mutating request rejection behavior
- CORS behavior on production domain
- Stripe webhook functionality

**Status:** NEEDS OPERATIONAL CAPABILITY.

---

### Finding 3 — Referer validation not implemented (INFORMATIONAL, ACCEPTED)

`Origin`, `Sec-Fetch-Site`, and strict CSRF tokens provide stronger and more reliable signals. No action required.

---

## 7. Test Evidence

### Existing Tests
- `src/server/security/securityPolicy.test.ts` covers exact-origin CORS rejection, trusted `CF-Connecting-IP`, CSRF rejection for disallowed origin, CSRF token binding, and bounded JSON checks.
- Worker tests exercise mutating API routes with `X-Meridian-AI-Request: 1`.

### Test Result in Prior Final Gate
- Full unit suite: PASS (527 tests, 73 suites, 0 failures)
- Worker suite: PASS (95 tests, 14 suites, 0 failures)

### Gap
No test in this review changed production to strict CSRF mode, because no client token replay implementation exists. Strict-mode token rejection/acceptance is covered only at the `verifyCsrfAndOrigin()` unit level if separately constructed, not as an end-to-end client behavior.

---

## 8. Remaining Uncertainty

1. Deployed production environment variable values and secret presence.
2. Live browser cross-site cookie behavior.
3. Live Stripe webhook delivery.
4. Non-browser API clients that rely on bearer tokens and custom headers.
5. Whether the owner chooses to implement strict CSRF token replay in clients.

---

## 9. Conclusion

**CSRF Security Status:** READY WITH CONDITIONS

The server boundary implements meaningful CSRF defenses and no confirmed exploit was found. The `REQUIRE_STRICT_CSRF_TOKEN=false` posture remains a hardening gap and owner decision. Final security readiness requires authorized production verification.
