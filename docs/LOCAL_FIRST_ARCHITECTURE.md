# Vossan AI — Local-First Product & Architecture Specification

## 1. Core Local-First Principle

Vossan AI is a **local application first**.

- **Free Users**: No account required. All personal data, business logic, XP Ledger, Personal Context Engine, search, analytics, and data export/import run strictly in the browser using IndexedDB (Dexie). Normal local workflows generate **0 Vossan AI Worker (`/api/*`) requests**. AI requests using a Free user's own Google AI Studio API Key (including `AQ`-prefixed keys) go **directly from the browser to Google Gemini**, bypassing Vossan AI Workers completely.
- **Premium Users (Designed; Future Milestone)**: IndexedDB remains the primary execution store. Premium introduces two **independent, opt-in** cloud capabilities — **Cloud API Key Vault** and **Multi-Device Sync** — neither of which is automatically enabled by a Premium subscription.

---

## 2. Verified Request Matrix

| User Type | Normal Local Action | AI Request | Cloud Key Vault | Multi-Device Sync | Status |
|---|---|---|---|---|---|
| **Free** | **0 Worker calls** (IndexedDB) | **Direct browser to provider** (`DirectBrowserAIProvider`) | Unavailable (`CapabilityDeniedError`) | Unavailable (`CapabilityDeniedError`) | **Implemented & Tested** |
| **Premium, cloud off** | **0 Worker calls** (IndexedDB) | **Direct browser to provider** | Off (`consent_not_enabled`) | Off (`consent_not_enabled`) | **Boundaries Implemented & Tested** |
| **Premium, key vault only** | **0 Worker calls** (IndexedDB) | Direct provider or explicitly selected proxy | Opt-in only (independent of sync) | Off (0 sync outbox) | **Boundaries Tested**; Cloud Vault future |
| **Premium, sync only** | **0 Worker calls** (IndexedDB) | Direct browser to provider | Off (local key only) | Explicit sync only (sensitive opt-in separate) | **Boundaries + L0 Contracts Tested**; D1 sync future |
| **Premium, both enabled** | **0 Worker calls** (IndexedDB) | User-selected path | Opt-in | Explicit sync only | **Boundaries + L0 Contracts Tested**; cloud services future |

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
- `CURRENT_RELEASE_CLOUD_AVAILABILITY` keeps `cloudKeyVaultServiceAvailable: false` and `multiDeviceSyncServiceAvailable: false` until future cloud milestones are built — zero fake accounts or placeholder cloud calls.

---

## 5. Implementation Status Boundary

### Current Implementation
- 100% Local-First IndexedDB (Dexie) persistence for all personal data, XP Ledger, Personal Context Engine, AI Coach history, Calibration, Analytics, and JSON export/import.
- Direct browser-to-provider AI for Free BYOK users (`DirectBrowserAIProvider`) with zero `/api/*` calls.
- Independent L0 capability boundaries (`src/domain/entitlements.ts`) and L0 sync/encryption/deletion contracts (`src/domain/syncContracts.ts`).
- Hardened Cloudflare Worker + Durable Objects backend (`worker.ts`, `sessionCoordinatorDO.ts`, `globalQuotaCoordinatorDO.ts`) for explicitly authorized server-proxy deployments.

### Designed but Not Implemented
- User account registration, login, and subscription billing/entitlement verification.
- Production Premium Cloud API Key Vault service and client-side Web Crypto E2EE key-wrapping UI.
- Production Cloudflare D1 sync tables, `UserSyncCoordinatorDO`, and `/api/sync/*` or `/api/account/*` endpoints.

### External Configuration Required
- Cloudflare Workers Paid account, custom domain routing, `ALLOWED_ORIGINS`, Turnstile keys, `SESSION_ENCRYPTION_KEY`, `CSRF_SIGNING_SECRET`, and Cloudflare Billing spending caps (only if deploying the optional Worker API layer; Free Local-First SPA can be served strictly via Cloudflare Static Assets).

### Verified Guarantees
- Verified by `src/application/localFirstAndPremiumBoundaries.test.ts`: zero `/api/*` calls for Free config/key/sync/AI flows, direct requests to Google Gemini with standard and `AQ`-prefixed keys via header only, key redaction on error, cancellation, zero silent Worker fallback, and independent Premium capability enforcement.
- Verified by `scripts/verify-dsm.ts`: zero circular imports, zero layer violations, zero server-only imports in browser code, direct provider URLs restricted solely to `src/infrastructure/ai/directBrowserAIProvider.ts`.
