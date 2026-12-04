# Vossan AI — Local-First Product & Architecture Specification

## 1. Core Local-First Principle

Vossan AI is a **local application first**, paired with an intentional **Free Premium (ad-supported)** and **Paid Premium (ad-free)** monetization model.

- **Free Local-First Mode (Default)**: No account required. All personal data, business logic, XP Ledger, Personal Context Engine, search, analytics, and data export/import run strictly in the browser using IndexedDB (Dexie). Normal local workflows generate **0 Vossan AI Worker (`/api/*`) requests** and **0 ads**. AI requests using a user's own Google AI Studio API Key (including `AQ`-prefixed keys) go **directly from the browser to Google Gemini**, bypassing Vossan AI Workers completely.
- **Free Premium (Ad-Supported — Implemented & Production Default via `PREVIEW_PREMIUM_FREE_FOR_ALL=true`)**: IndexedDB remains the primary execution store. Opting into Premium Mode unlocks **Multi-Device Sync** (explicit opt-in), **Leaderboard**, and **Community** at no cost, supported by designated ad placeholders and AdBlock detection. **The Google AdSense integration is enabled** (`ADS_ENABLED=true`) for site verification and review, but **no AdSense slot IDs are published**, so no ad unit can be requested and no ad script is loaded; advertising consent defaults to **unknown/denied** and must be granted explicitly before any ad script or request. `hasPremiumEntitlement` is **not** required for core Free Premium access.
- **Paid Premium (Future Ad-Free Upgrade)**: Includes all Free Premium features and suppresses advertisements (`shouldShowAds = showPremiumFeatures && !hasPremiumEntitlement`). Payment purchases an ad-free experience independently of core feature access. Cloud API Key Vault remains a separate future opt-in capability.

---

## 2. Verified Request Matrix

| User Type | Normal Local Action | AI Request | Cloud Key Vault | Multi-Device Sync | Status |
|---|---|---|---|---|---|
| **Free** | **0 Worker calls** (IndexedDB) | **Direct browser to provider** (`DirectBrowserAIProvider`) | Unavailable (`CapabilityDeniedError`) | Unavailable (`CapabilityDeniedError`) | **Implemented & Tested** |
| **Premium, cloud off** | **0 Worker calls** (IndexedDB) | **Direct browser to provider** | Off (`consent_not_enabled`) | Off (`consent_not_enabled`) | **Boundaries Implemented & Tested** |
| **Premium, key vault only** | **0 Worker calls** (IndexedDB) | Direct provider or explicitly selected proxy | Opt-in only (independent of sync) | Off (0 sync outbox) | **Boundaries Tested**; Cloud Vault future |
| **Premium, sync only** | **0 Worker calls** (IndexedDB) | Direct browser to provider | Off (local key only) | Explicit sync only (sensitive opt-in separate) | **Implemented in source + Worker config; deployment NOT VERIFIED** |
| **Premium, both enabled** | **0 Worker calls** (IndexedDB) | Direct browser or explicitly selected proxy | Opt-in | Explicit sync only | **Implemented in source + Worker config; deployment NOT VERIFIED** |

---

## 3. Direct Browser-to-Provider AI Architecture (Free BYOK)

Implemented in `src/infrastructure/ai/directBrowserAIProvider.ts` (L2 Infrastructure), wired as the default `AIProvider` in `src/bootstrap/container.ts`:

1. **Zero Duplication**: Implements the existing `AIProvider` interface (`src/domain/aiContracts.ts`), reusing `AIService`, `LocalAIRoutingService`, `CalibrationService`, `CoachActionService`, `PersonalContextEngine`, and all UI screens unchanged.
2. **Direct Google Gemini Requests**:
   - Generation, SSE Streaming, and Decision 1 Classification go directly from the browser to Google's Generative Language API using the API key header (never in URLs, query strings, logs, or error messages).
   - Preserves standard and `AQ`-prefixed Gemini key support (`validateGeminiApiKeyFormat`), JSON mode, vision attachments, thinking levels, SSE streaming, cancellation (`AbortSignal`), timeouts, and error normalization with secret redaction.
3. **Browser-Local Key Storage & Security Limitations**:
   - Stored locally on the current device (`meridian.local.ai.config.v1`) and never uploaded to Vossan AI Workers, `SessionCoordinatorDO`, D1, KV, or R2.
   - **Honest Security Limitation**: Browser-local storage is accessible to the device owner, browser DevTools, and browser extensions with site access. It is **not** equivalent to a hardware-backed enclave or server-side secret vault.
4. **Provider CORS Behavior & Zero Silent Proxy Fallback**:
   - Google Gemini's Generative Language REST API supports browser CORS.
   - Custom OpenAI-compatible HTTPS endpoints require the user's chosen provider to return permissive CORS headers for direct browser access.
   - If a direct browser request fails due to CORS or network restrictions, `DirectBrowserAIProvider` **never silently falls back to Vossan AI Workers**. It surfaces a clear `AIError` and preserves user control.
5. **Preserved Server-Proxy Path**:
   - `src/infrastructure/ai/httpGeminiProvider.ts` remains intact for explicitly authorized server-proxy configurations (`effectiveAiTransport === 'explicit_server_proxy'`).

---

## 4. Independent Premium Capability Boundaries

Implemented in pure L0 domain module `src/domain/entitlements.ts` and exposed via `AppServices.capabilities` (`LocalOnlyCapabilityBoundary`):

- Five independent flags: `hasPremiumEntitlement`, `cloudKeyVaultEnabled`, `multiDeviceSyncEnabled`, `reflectionSyncConsent`, `coachHistorySyncConsent`.
- `shouldCreateSyncOutbox` is strictly `false` for Free users and for Premium users with sync disabled.
- `CURRENT_RELEASE_CLOUD_AVAILABILITY` now reflects source/configuration truth: `multiDeviceSyncServiceAvailable: true` and `explicitServerProxyAvailable: true` because D1/DO sync and server AI proxy code are implemented and wired in `wrangler.worker.jsonc`; `cloudKeyVaultServiceAvailable: false` because the Cloud API Key Vault is not implemented. Whether a deployment is live remains **NOT VERIFIED** by this pure domain module.

---

## 5. Implementation Status Boundary

### Current Implementation
- 100% Local-First IndexedDB (Dexie) persistence for all personal data, XP Ledger, Personal Context Engine, AI Coach history, Calibration, Analytics, and JSON export/import.
- Direct browser-to-provider AI for Free BYOK users (`DirectBrowserAIProvider`) with zero `/api/*` calls.
- Transmission-boundary third-party AI disclosure gate (`ThirdPartyAIDisclosureGate`) shared by UI state and the direct provider; missing/revoked consent blocks network I/O before any request is sent.
- Advertising consent is tri-state (`unknown` / `granted` / `denied`) with `unknown` and `denied` both blocking ad script/network activity. Enabling Premium Mode never grants ad consent.
- Independent L0 capability boundaries (`src/domain/entitlements.ts`) and L0 sync/encryption/deletion contracts (`src/domain/syncContracts.ts`).
- **Free Premium (ad-supported, `PREVIEW_PREMIUM_FREE_FOR_ALL=true`)**: Opt-in account registration/login (`/api/auth/*`), Cloudflare D1 sync tables (`meridian-premium-db`), `UserSyncCoordinatorDO`, Multi-Device Sync (`/api/sync/*`), Leaderboard (`/api/leaderboard`), Community (`/api/community/*`), designated ad placeholders (`AdSenseSlot`), and AdBlock detection/guidance (`AdBlockPremiumGate`).
- Hardened Cloudflare Worker + Durable Objects backend (`worker.ts`, `sessionCoordinatorDO.ts`, `globalQuotaCoordinatorDO.ts`, `userSyncCoordinatorDO.ts`).

### Designed / Deferred Future Integrations
- **Paid Premium (Ad-Free Upgrade)**: Payment provider & webhook billing to grant `hasPremiumEntitlement=true` solely for ad suppression (`shouldShowAds = showPremiumFeatures && !hasPremiumEntitlement`), without gating core Free Premium features.
- **Google AdSense Live Integration**: Live publisher/slot IDs (`VITE_ADSENSE_PUBLISHER_ID` and slot vars) to replace the current Free Premium ad placeholders when ready.
- **Gemini Live / real-time audio**: No Gemini Live client or audio transmission path exists in the current source. Any future live audio surface must add a separate `audio_analysis` disclosure gate before its first transmission; microphone permission alone is not third-party data consent.
- **Cloud API Key Vault**: Optional client-side Web Crypto E2EE API key vault service (strictly independent of Multi-Device Sync).
- **Transactional Email Delivery**: External email provider for `/api/auth/verify-email/*` and `/api/auth/recovery/*`.

### External Configuration Required
- Cloudflare Workers Paid account, custom domain routing, `ALLOWED_ORIGINS`, Turnstile keys, `SESSION_ENCRYPTION_KEY`, `CSRF_SIGNING_SECRET`, and Cloudflare Billing spending caps (only if deploying the optional Worker API layer; Free Local-First SPA can be served strictly via Cloudflare Static Assets).

### Verified Guarantees
- Verified by `src/application/localFirstAndPremiumBoundaries.test.ts`: zero `/api/*` calls for Free config/key/sync/AI flows, direct requests to Google Gemini with standard and `AQ`-prefixed keys via header only, key redaction on error, cancellation, zero silent Worker fallback, and independent Premium capability enforcement.
- Verified by `src/application/premiumModeAndAds.test.ts` and `src/server/ai/aiGovernance.test.ts`: ad consent defaults to unknown/denied, Premium Mode does not grant ad consent, denied consent cannot load ad scripts or make ad requests, and missing/revoked AI disclosure consent blocks the direct provider before network I/O.
- Verified by `scripts/verify-dsm.ts`: zero circular imports, zero layer violations, zero server-only imports in browser code, direct provider URLs restricted solely to `src/infrastructure/ai/directBrowserAIProvider.ts`.
