# Vossan AI — CSRF Testing

## Test categories

### Server token validation

- `src/server/security/csrfStrict.test.ts`
  - valid strict token accepted
  - missing and malformed tokens rejected
  - invalid token rejected
  - cross-session token rejected
  - stale-epoch token rejected
  - authenticated-session cookie binding
  - cross-origin rejection
  - malformed Referer rejection
  - read-only requests remain unaffected
  - bearer-authenticated request policy

### Worker request handling

- `src/server/cloudflare/csrfWorkerIntegration.test.ts`
  - safe GET issues `x-meridian-csrf-token`
  - strict-mode mutating request without token rejected (403)
  - same request with valid token passes the CSRF boundary (404 from unknown-route handler)
  - response token refresh header present

- `src/server/cloudflare/premiumBackend.test.ts`
  - registration response issues a token bound to the newly created `meridian_auth_sid`
  - existing billing, sync, device, backup, and account lifecycle tests continue to pass

### Client integration

- `src/infrastructure/security/csrfTokenStore.test.ts`
  - capture from response
  - attach to request
  - refresh and invalidation
  - concurrent refresh coalescing
  - ignore responses without a token

- `src/infrastructure/ai/httpGeminiCsrf.test.ts`
  - provider captures token from safe response and attaches it to state-changing request

- `src/infrastructure/premium/httpPremiumCsrf.test.ts`
  - premium backend captures token and attaches it to state-changing request

## Commands

Focused:

```bash
node --import tsx --test src/server/security/csrfStrict.test.ts src/infrastructure/security/csrfTokenStore.test.ts
node --import tsx --test src/server/cloudflare/csrfWorkerIntegration.test.ts
node --import tsx --test src/infrastructure/ai/httpGeminiCsrf.test.ts src/infrastructure/premium/httpPremiumCsrf.test.ts
```

Project checks:

```bash
npm test
npm run test:worker
npm run typecheck
npm run worker:config:check
npm run ads:config:check
npm run test:architecture
npm run build
```

## Security properties verified

- Tokens are HMAC-SHA256 bound to a session identity and 15-minute epoch.
- Tokens from another session or another epoch are rejected.
- Session cookies remain `HttpOnly`, `SameSite=Lax`, and `Secure` on HTTPS.
- Strict mode rejects state-changing browser requests without a valid token.
- Same-origin application flows continue to work with token replay.
- Read-only requests are unaffected.
- Webhook signature tests pass with the browser CSRF bypass unchanged.
- Client token state is memory-only and single-instance.

## Known limitations and manual verification

- Browser E2E with real cookies and both clients in the same page was NOT RUN.
- Production CSRF runtime behavior, secret presence, and Origin/CORS behavior are NOT VERIFIED.
- Physical mobile-device and screen-reader testing are outside this CSRF test scope.
- CSRF token rotation across a 15-minute boundary was verified at unit level, not in a long-running browser session.
