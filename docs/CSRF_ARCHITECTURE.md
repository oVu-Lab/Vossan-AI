# Vossan AI — CSRF Architecture

**Status:** PARTIAL — local implementation and automated verification complete; production runtime verification remains BLOCKED.

## Threat model

CSRF protects cookie-authenticated browser requests to the Cloudflare Worker. The attacker is assumed to be able to cause a browser to issue cross-site navigations or fetches, but cannot read same-origin responses or set custom headers on a cross-origin request without a successful CORS preflight. Browser cookies are `HttpOnly`, `SameSite=Lax`, and `Secure` on HTTPS.

## Token lifecycle

```mermaid
sequenceDiagram
  participant Browser
  participant Worker
  participant Premium API
  Browser->>Worker: GET /api/ai/config (safe)
  Worker-->>Browser: JSON + x-meridian-csrf-token
  Note over Browser: Token stored in memory only
  Browser->>Worker: POST/PATCH/DELETE + token + cookie
  Worker->>Worker: Origin/Referer + token validation
  Worker->>Premium API: Authorized request (if Premium route)
```

### Issuance

- Server: `src/server/cloudflare/worker.ts` issues a token on every JSON API response via `respondJson()` when `CSRF_SIGNING_SECRET` is configured.
- Token name: `x-meridian-csrf-token`.
- Token generation: `createCsrfToken()` in `src/server/security/cryptoUtils.ts` uses HMAC-SHA256 with cryptographically secure Web Crypto primitives.
- Token identity: `meridian_auth_sid` when present, otherwise `meridian_ai_sid`, otherwise a newly generated anonymous session ID that is also set in the `Set-Cookie` header.
- Token epoch: `floor(Date.now() / 15m)`. Tokens from other epochs are rejected.
- Register/login: `src/server/cloudflare/premiumRoutes.ts` reissues the token bound to the newly created `meridian_auth_sid` so account switching cannot reuse a previous token.

### Client storage

- Single shared manager: `src/infrastructure/security/csrfTokenStore.ts`.
- Storage: module memory only. No `localStorage`, `sessionStorage`, IndexedDB, URLs, or logs.
- Token generation counter detects refresh; `clearCsrfToken()` invalidates cached state on logout.
- Concurrent refreshes share a single in-flight promise.

### Request transmission

- `HttpGeminiProvider` captures tokens from every Worker response and attaches the token to state-changing `/api/ai/*` requests.
- `HttpPremiumBackendAdapter` captures tokens from every response, attaches the token to all requests, and performs at most one retry when a state-changing request fails with 403 after the token generation changed.
- Browser clients send credentials with `credentials: 'same-origin'` or `credentials: 'include'`.

## Server validation

`verifyCsrfAndOrigin()` in `src/server/security/corsAndCsrf.ts` performs:

1. Exempts `GET`, `HEAD`, and `OPTIONS`.
2. Rejects Origins that are neither same-origin nor explicitly allowed.
3. Rejects `Sec-Fetch-Site: cross-site` without an allowed Origin.
4. Validates Referer when present; malformed or cross-origin Referers are rejected.
5. Requires a valid HMAC token on all state-changing browser requests when strict mode is enabled.
6. Accepts bearer-authenticated server clients without a browser CSRF token; these requests still pass CORS/Origin validation and the application's existing bearer-token authorization.

Strict mode is enabled in all Wrangler environments via `REQUIRE_STRICT_CSRF_TOKEN=true`.

## Cookie and CORS behavior

- Session cookies remain `HttpOnly`, `SameSite=Lax`, `Max-Age`, and `Secure` on HTTPS.
- CORS remains exact-origin allowlist based; no wildcard or permissive credentials policy was introduced.
- `Access-Control-Allow-Headers` and `Access-Control-Expose-Headers` include the canonical `x-meridian-csrf-token` header name.

## Webhook exception

`POST /api/billing/webhook` continues to bypass browser CSRF checks and is authenticated only by Stripe signature verification. No browser CSRF requirements were applied to webhook requests.

## Error handling

CSRF/origin failures return HTTP 403 with `code: AUTH_ERROR` and a generic message. The specific reason is recorded only in structured audit logs. Tokens are never logged or returned in URLs.

## Known limitations

- Session revocation invalidates authorization through existing session/device checks; the CSRF token itself is HMAC-bound but not a server-side revocation list.
- Browser bearer-token storage, if any, is outside this CSRF flow; bearer requests were not browser-authentication tested.
- Production runtime behavior requires authorized deployment verification.
