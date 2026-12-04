# Vossan AI Release Readiness

> Final engineering closure before a separate deployment authorization decision. Source/config verified locally; deployed production behavior is **NOT VERIFIED**. No secrets were read or exposed.

## Release scope

- Local-first PWA workspace: onboarding, goals, habits, tasks, reflections, XP, export/import, reset, privacy controls.
- Default AI path: direct browser-to-provider BYOK (Gemini or custom HTTPS provider).
- Optional explicit server proxy (`/api/ai/*`) in Express and Cloudflare Worker implementations.
- Premium account/sync/E2EE/leaderboard/community source paths are implemented but opt-in and not live-verified.
- Payments, analytics, and real email delivery remain disabled/unimplemented.
- AdSense core implementation is present, but advertising configuration, Google account/site approval, legal/consent review, and real advertising activation remain pending/disabled.

## Verified implementation

- Third-party AI disclosure is version-bound (`THIRD_PARTY_DISCLOSURE_VERSION = 1`), provider/endpoint-scoped, and enforced before direct/proxy generation, streaming, classification, decision evaluation, connection tests, and custom model discovery.
- Export sanitization strips credential-like fields and raw JWK material recursively; tested.
- Local factory reset, deletion receipts, sync deletion/tombstones, offline device deletion isolation, and sensitive sync defaults have regression coverage.
- Express `/api/ai/*` tests run through a test-only in-memory Express HTTP boundary that preserves real routing, middleware, cookies, SSE, and abort behavior while avoiding the sandbox-blocked TCP listener.
- CSRF/origin, Turnstile presence, rate limits, request schemas, model allowlists, SSRF guards, credentials redaction, and safe audit logging are implemented and covered where testable locally.
- Architecture checks pass with zero circular dependencies and zero layer violations.
- AdSense core implementation includes isolated placement contracts, build-time publisher/slot configuration, fail-closed validation, consent-gated script loading, duplicate script prevention, post-load consent-revocation coverage, ad-block/failure classification, Free Local-First/Paid Premium isolation, synchronized least-privilege app CSP sources, and a source-level disabled flag.

## Unverified runtime behavior

- No live provider calls, production deployment, Preview deployment, remote D1 migration, account operation, real email, payment, or advertising activation was performed.
- Actual Cloudflare production bindings and deployed runtime state are **NOT VERIFIED**; repository configuration is deployment-ready by local config checks only.
- Browser E2E cannot launch under current no-escalation sandbox rules (`node e2e/scenario-a-ui.mjs` exits at Chromium launch with `SIGABRT` and `kill EPERM`); existing prior evidence is retained but not treated as a fresh pass.
- Advertising browser E2E (`node e2e/scenario-ads.mjs`) targets the Phase 5 production state (`APP_CONFIG.ads.enabled = true`, zero published slot IDs) under the default Chromium sandbox (no escalation), verifying that across all five routes no live ad unit, ad script, ad queue push, or Google ad request occurs, plus desktop/mobile stability, Free Local-First isolation, consent persistence, and Free-to-Paid transition. All five placement IDs and reserved dimensions are covered by unit/SSR tests (`adSenseSlot.test.tsx`). Not verified: live rendered ad-slot visuals and fill outcomes (no slot IDs published), and the guardian's AdSense account advertising toggle state.

## Product-tier availability

| Tier | Status | Notes |
|---|---|---|
| Free Local-First | Engineering-ready with limitations | No account required for local workflows; local data stays on device unless user invokes AI/provider or optional service; no ads/sync. |
| Free Premium | Source/config only | Account/sync/leaderboard/community implemented but runtime unverified; AdSense core implementation present, configuration and account/site approval pending, activation disabled; ad consent defaults unknown/denied. |
| Paid Premium | Not available | No payment, subscription, cancellation, or paid entitlement implementation; do not advertise as available. |

## Advertising status

| Area | Status |
|---|---|
| AdSense core implementation | **Implemented** |
| Advertising configuration | **Pending** — valid `VITE_ADSENSE_*` build-time values are not configured. |
| Google AdSense account/site approval | **Pending** — no external account/site verification was performed. |
| Legal and consent review | **Pending** — privacy/terms drafts still require counsel review for advertising. |
| Real advertising activation | **Disabled** — `APP_CONFIG.ads.enabled` is currently `false`; no live ad serving was performed. |

## Legal and business status

- Legal drafts exist under `docs/legal/` and are marked **DRAFT — LEGAL REVIEW REQUIRED**.
- Entity name, address, privacy/support contacts, governing law, effective date, retention approvals, age policy, GDPR/UK GDPR basis, US state applicability, COPPA decision, provider agreements, and transfer assessments remain unresolved.
- EU/UK and California/other US state availability cannot be asserted as compliant. Younger-user availability is not established because no age policy/assurance decision exists.

## Test evidence (Phase 4.2 final)

- `npm test` — **PASS**: 359 tests, 359 pass, 0 fail, 46 suites.
- `npx tsc --noEmit` — **PASS**.
- `npm run lint` — **PASS** (`tsc --noEmit`; no separate formatter configured).
- `npm run build` — **PASS**; large-chunk warning only.
- `npm run worker:bundle:check` — **PASS**.
- `npm run worker:config:check` — **PASS (DEPLOY-READY)**.
- `node --import tsx scripts/verify-dsm.ts` — **PASS**: 135 modules, 743 edges, 0 violations.
- `node e2e/scenario-a-ui.mjs` — **BLOCKED**: Chromium launch fails under current sandbox (`SIGABRT`/`kill EPERM`); no escalation used. Prior stored evidence passed but is stale relative to current build.
- `git diff --check` — **PASS**.

## Phase 5.4 verification evidence

- Focused ads runtime/entitlement/config tests — **PASS**: 53 tests, 0 fail.
- Full `npm test` — **PASS**: 410 tests, 0 fail.
- `npx tsc --noEmit` — **PASS**.
- `npm run lint` — **PASS** (`tsc --noEmit`; no separate formatter configured).
- `npm run worker:bundle:check` — **PASS**.
- `npm run worker:config:check` — **PASS (DEPLOY-READY)**.
- `node --import tsx scripts/verify-dsm.ts` — **PASS**: 136 modules, 749 edges, 0 violations.
- `git diff --check` — **PASS**.
- `npm run build` — **PASS** during browser E2E preparation.
- `node e2e/scenario-ads.mjs` — **BLOCKED**: Chromium bootstrap failed with Mach port `bootstrap_check_in ... Permission denied (1100)` and `SIGTRAP`; 0 browser assertions executed. No escalation used.

## Phase 5.5 verification evidence

- Full `npm test` — **PASS**: 415 tests, 0 fail (including five-placement regression suite, kill-switch `disabled` status test, and `public/_headers` CSP parity test).
- `npx tsc --noEmit` — **PASS**.
- `npm run lint` — **PASS**.
- `npm run build` — **PASS**.
- `npm run worker:bundle:check` — **PASS**.
- `npm run worker:config:check` — **PASS (DEPLOY-READY)**.
- `npm run ads:config:check` — **PASS (ads disabled; fail-closed)**.
- `npm run test:architecture` — **PASS**: 0 circular dependencies, 0 layer violations.
- `git diff --check` — **PASS**.
- `node e2e/scenario-ads.mjs` — **PASS (kill-switch-disabled scope)**: 32/32 assertions passed in Chromium `159.0.8154.6` with default sandbox and no escalation. Active live ad-slot visual rendering remains **NOT VERIFIED** while `APP_CONFIG.ads.enabled` is `false`.

## Deployment prerequisites

1. Complete legal/business decisions and publish reviewed privacy/terms documents.
2. Obtain deployment authorization; this phase performs no deployment.
3. Verify Cloudflare account/resources only during authorized deployment workflow; do not modify remote state now.
4. Apply D1 migrations `0001`–`0005` only in the authorized deployment procedure after backup/rollback confirmation.
5. Confirm production Worker/Pages env vars and secret names (not values), including Turnstile hostname and allowed origins.
6. Confirm rollback plan: redeploy previous Worker version and Pages deployment; preserve D1 backup/PITR path; do not assume schema down-migrations exist.
7. Re-run browser E2E in an environment where Playwright is permitted, on the exact candidate build.

## Known limitations

- No fresh browser E2E or live-provider verification under current restrictions.
- Local config validation does not prove deployed runtime behavior.
- Express/Pages/Worker route tests use mocked upstream providers and in-memory HTTP boundaries, not real external integrations.
- Legal/business blockers prevent an uncompromised public launch.

Explicit release blockers: see [`RELEASE_BLOCKERS.md`](./RELEASE_BLOCKERS.md).

Advertising setup details: see [`ADSENSE_SETUP.md`](./ADSENSE_SETUP.md), [`ADVERTISING_TEST_PLAN.md`](./ADVERTISING_TEST_PLAN.md), and [`MONETIZATION_ARCHITECTURE.md`](./MONETIZATION_ARCHITECTURE.md).

