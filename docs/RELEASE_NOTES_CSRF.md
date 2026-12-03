# Release Notes — CSRF Implementation Recovery

**Status:** PARTIAL — implementation and automated local checks pass; release remains **NOT READY — DO NOT DEPLOY**.

## Security improvements

- Strict CSRF token enforcement is enabled in all Wrangler environments.
- Every JSON API response can issue a session-bound, epoch-bound CSRF token.
- State-changing browser requests require a valid token.
- Origin, `Sec-Fetch-Site`, and Referer checks remain active as additional defenses.
- CORS remains exact-origin allowlist based; no permissive fallback was introduced.
- Webhook signature verification remains the sole authentication mechanism for Stripe webhooks.

## Client integration changes

- Added one shared in-memory CSRF token manager.
- `HttpGeminiProvider` captures response tokens and replays them on state-changing Worker API calls.
- `HttpPremiumBackendAdapter` captures tokens, replays them on Premium requests, and performs a bounded retry after token refresh.
- Logout clears cached token state.
- Registration and login responses issue a token bound to the newly created account session.

## Compatibility considerations

- Browser clients must be able to receive and send the `x-meridian-csrf-token` header.
- Non-browser bearer-authenticated API clients remain exempt from browser CSRF tokens but still require valid bearer authorization and Origin/CORS acceptance.
- Missing `CSRF_SIGNING_SECRET` means no token is issued; strict mode will reject browser state-changing requests. Deployment must verify the secret exists.

## Test results

- `npm test`: PASS (540 tests, 78 suites, 0 failures).
- `npm run test:worker`: PASS (108 tests, 19 suites, 0 failures).
- `npm run typecheck`: PASS.
- `npm run worker:config:check`: PASS (DEPLOY-READY configuration validation).
- `npm run ads:config:check`: PASS with existing fail-closed warning: publisher ID set, zero slot IDs, manual ad placements disabled.
- `npm run test:architecture`: PASS (160 modules, 905 imports, 0 circular dependencies, 0 layer violations).
- `npm run build`: PASS with non-blocking Vite/rolldown warnings.

## Known limitations

- Production runtime CSRF behavior and secret presence remain unverified.
- Browser E2E with real cookies and both clients together was NOT RUN.
- Token rotation across a real 15-minute browser session was NOT RUN.
- No claim of WCAG or full release readiness is made by these notes.
