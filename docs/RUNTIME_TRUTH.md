# Runtime Truth & Feature Availability

> **Verified from repository source and non-secret configuration only.** Deployed production behavior is **NOT VERIFIED** unless explicitly noted. This document does not inspect secrets, remote databases, or live deployments.

## Availability matrix

| Capability | Implemented in source | Default behavior | Repository production config | Deployed runtime |
|---|---|---|---|---|
| Local IndexedDB workspace, export/import, reset | Yes | Enabled | Static SPA | NOT VERIFIED |
| Direct browser-to-provider AI (BYOK) | Yes | Default AI path | Enabled by client composition root | NOT VERIFIED |
| Optional server AI proxy (`/api/ai/*`) | Yes (Worker + Express) | Not selected by default client | Worker routes configured | NOT VERIFIED |
| Account registration/login/session | Yes | Off until Premium Mode/account action | D1 + DO bindings configured | NOT VERIFIED |
| Multi-device sync + E2EE | Yes | Off; explicit sync opt-in | D1 + `UserSyncCoordinatorDO` configured | NOT VERIFIED |
| Account export/deletion | Yes | Available to authenticated account | D1 configured | NOT VERIFIED |
| Leaderboard/community | Yes | Premium Mode UI; account required | D1 configured | NOT VERIFIED |
| Cloud API Key Vault | No | Unavailable | No binding | NOT APPLICABLE |
| Transactional email delivery | Port only | Unavailable (`503 EMAIL_DELIVERY_NOT_CONFIGURED`) | No provider bound | NOT VERIFIED |
| Live Google AdSense | Integration enabled, no ad units published | **Enabled** (`ADS_ENABLED=true`); publisher ID set for verification, zero slot IDs | No ad IDs configured | No ad requests possible; no slots render live |
| Paid Premium / payments | No | Unavailable | No provider | NOT APPLICABLE |
| Gemini Live / real-time audio | No | Unavailable | No client | NOT APPLICABLE |

## Entitlement model

- **Free Local-First:** local workspace only; direct browser AI when user configures a key; no cloud sync outbox.
- **Free Premium:** Premium Mode can expose account/sync/leaderboard/community; sync remains explicit opt-in; ads are not live and ad consent defaults to unknown/denied.
- **Paid Premium (future):** intended ad-free tier; no payment implementation.

## Evidence

- `src/domain/entitlements.ts`
- `src/bootstrap/container.ts`
- `src/server/cloudflare/worker.ts`
- `wrangler.worker.jsonc`, `wrangler.jsonc`, `wrangler.pages.jsonc`
- `src/application/localFirstAndPremiumBoundaries.test.ts`
- `src/application/premiumModeAndAds.test.ts`
