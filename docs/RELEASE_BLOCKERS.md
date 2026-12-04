# Vossan AI Release Blockers

> Updated for Phase 5.5 AdSense release readiness audit. Engineering blockers are separated from legal, business, external-provider, and advertising items. Deployment authorization is a separate decision.

## Engineering / verification blockers

| Blocker | Status | Evidence | Required action |
|---|---|---|---|
| Fresh browser E2E under current sandbox | **BLOCKED** | `node e2e/scenario-a-ui.mjs` fails at Chromium launch (`SIGABRT` / `kill EPERM`). Stored prior evidence is PASS but stale. | Re-run supported E2E in an environment permitted by repository rules, on the exact candidate build. No escalation was used here. |
| Advertising browser E2E and active five-placement visual verification | **PARTIALLY VERIFIED / LIVE VISUAL PENDING** | Phase 5 `node e2e/scenario-ads.mjs` targets the production state (`APP_CONFIG.ads.enabled = true`, zero published slot IDs) with the default Chromium sandbox, verifying zero live ad units, ad scripts, queue pushes, and Google ad requests across all 5 routes, desktop/mobile stability, Free Local-First isolation, consent persistence, and Paid Premium transition. Active rendered ad-slot visuals are not exercised because no slot IDs are published. | Re-run visual placement verification on an authorized candidate build after real slot IDs are published, and confirm the guardian's AdSense account advertising state separately. |
| Deployed runtime verification | **NOT VERIFIED** | Local-only boundary; no Cloudflare account operations performed. | During authorized deployment, verify Pages/Worker bindings, health, Turnstile fail-closed behavior, and API smoke tests. |
| Live-provider verification | **NOT VERIFIED** | All provider calls are mocked in tests. | Manually test with a non-production BYOK key in a permitted browser environment; never in this phase. |
| AdSense configuration | **PENDING** | No valid build-time `VITE_ADSENSE_PUBLISHER_ID` or `VITE_ADSENSE_SLOT_*` values are configured. | Obtain real publisher/slot IDs and rebuild the frontend with the approved values. |
| Google AdSense account/site approval | **PENDING** | No external AdSense account or site verification was performed. | Complete Google AdSense account setup, site verification, policy review, and any required `ads.txt` publication. |
| Advertising legal/consent review | **PENDING** | Privacy/terms drafts remain drafts; launch-region consent requirements are unresolved. | Obtain counsel review for advertising disclosure, consent behavior, transfers, and launch regions. |
| Real advertising activation | **DISABLED** | `APP_CONFIG.ads.enabled` is `false`; no live ad serving was performed. | Keep disabled until configuration, approval, legal review, and browser verification are complete. |

Resolved engineering blockers:

- 16 Express listener failures: resolved with a test-only in-memory Express HTTP boundary (`src/server/ai/testHttpBoundary.ts`) that preserves real Express middleware/routing/SSE/abort behavior while avoiding `listen(0, '127.0.0.1')`. Full `npm test` suite passes (415 tests in Phase 5.5).
- `tsx` IPC failure for `npm run test:architecture`: equivalent direct command `node --import tsx scripts/verify-dsm.ts` passes; npm wrapper remains environment-dependent but is not an implementation defect.

## Legal blockers

- Legal entity name, registered address, privacy contact, support contact, governing law/venue, and effective date are placeholders.
- Privacy Policy and Terms of Service drafts require qualified legal review before publication or public operation.
- GDPR/UK GDPR applicability, lawful bases, processor terms, international transfers, DPO/representative decisions, and records of processing are unresolved.
- CCPA/CPRA and other US state privacy applicability, notices, rights workflows, and “Do Not Sell/Share” analysis are unresolved.
- COPPA/age policy and intended audience decision are unresolved; no age gate or assurance exists.
- Retention periods (including proposed 90-day lifecycle events and 365-day deletion tombstones/receipts) require approval.
- AI disclosure sufficiency, provider terms, consumer-protection claims, and future advertising/payment disclosures require review.
- Advertising-specific privacy disclosures, consent requirements, Google AdSense terms, `ads.txt` obligations where applicable, and launch-region rules require legal review.

## Business blockers

- Free Premium, Paid Premium, advertising, and payment positioning must match implementation: no payments/subscriptions/refunds/paid entitlements exist. AdSense core implementation exists, but configuration and approval are pending and live ads remain disabled.
- Decide target jurisdictions and whether to restrict availability pending legal review.
- Decide younger-user availability; current implementation does not establish an age policy.
- Decide support/contact and privacy request operations.

## External-provider blockers

- Google Gemini and any custom AI provider terms, data processing agreements, retention, and transfer mechanisms must be reviewed before production use.
- Cloudflare Turnstile production hostname/site key and fail-mode must be verified during authorized deployment configuration.
- Cloudflare D1 backup/PITR behavior and provider retention are not verifiable from this repository.
- Transactional email provider is not configured; verification/recovery email features remain unavailable until a provider is selected and configured.
- Google AdSense account/site approval and `ads.txt` requirements are external to the repository and cannot be verified locally.

## Deployment prerequisites

- Obtain explicit deployment authorization.
- Complete legal/business decisions above.
- Verify non-secret production configuration and secret names only; never expose values.
- Apply migrations `0001`–`0005` only under the authorized deployment procedure with backup/rollback confirmation.
- Re-run full verification and browser E2E against the exact candidate build.
- Keep payments, analytics, and real email disabled unless separately authorized and implemented.
- Keep real advertising disabled until `docs/ADSENSE_SETUP.md` configuration and `docs/ADVERTISING_TEST_PLAN.md` verification are complete.

