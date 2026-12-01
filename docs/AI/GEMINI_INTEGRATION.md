# AI Provider Architecture, Local-First Multi-Generation Routing & Quota Governance

## AI Request Paths & API Key Storage

Vossan AI has two AI request paths. **The default is direct browser-to-provider** (`src/infrastructure/ai/directBrowserAIProvider.ts`); the server-side proxy below is an explicit, opt-in configuration.

1. **Direct Browser-to-Provider (default, Free Local-First BYOK)** — requests go from the browser straight to Google Gemini (`generativelanguage.googleapis.com`) or the user's configured HTTPS custom provider, bypassing Vossan AI Workers entirely. The user's key is stored in browser `localStorage` on the current device under `meridian.local.ai.config.v1`. It is **not** hard-coded into client bundles, **not** transmitted to Vossan AI backend services, and is sent only to the configured external provider. Browser-local storage is accessible to the device owner, DevTools, and extensions with site access, and is **not** equivalent to hardware-backed key storage. If a direct request fails (CORS, network), the client surfaces an error and **never** silently falls back to the proxy.
2. **Server-Side Proxy (explicit opt-in)** — all AI calls pass through Vossan AI's server-side proxy routes in `server.ts` (`/api/ai/*`). On this path, API keys are **never** stored in browser storage (`IndexedDB`, `localStorage`, `sessionStorage`), URLs, logs, or API responses.

### Third-Party Disclosure Boundary

All external AI generation/streaming/classification/connection-test/model-discovery paths are gated by `ThirdPartyAIDisclosureGate` at the transmission boundary, not only in UI components. Consent is remembered per provider identity and purpose (`coach_conversation`, `image_analysis`, `audio_analysis`) and is version-bound (`THIRD_PARTY_DISCLOSURE_VERSION = 1`). Missing, invalid, outdated, or revoked consent throws `THIRD_PARTY_AI_DISCLOSURE_REQUIRED` before any provider network request. Context-selection toggles limit categories but do not guarantee complete PII removal; the disclosure copy states this explicitly. `src/infrastructure/ai/geminiLiveClient.ts` is absent from the working tree and from full Git object history, and no WebSocket/real-time Gemini path is reachable. Browser speech recognition used for dictation is documented as an alternate browser/OS audio-processing path; its transcript still passes through the AI disclosure gate before provider transmission. If a real-time path is added later it must use the `audio_analysis` gate before its first audio or text transmission.

## Supported Provider Modes (Server-Proxy Path)
1. **Google Gemini (Default)**
   - Uses a user-entered Gemini API key stored strictly in server memory (`ServerCredentialVault`, bound to a 256-bit `HttpOnly` session cookie) or falls back to `process.env.GEMINI_API_KEY` when configured on the server.
   - Model selection is 100% automatic and application-controlled across multiple Gemini generations; no manual Gemini model selector is exposed in the UI.
2. **Custom Provider (OpenAI-Compatible HTTPS)**
   - Supports user-configured HTTPS Base URL, API Key (server-side session memory only), `/models` discovery with manual model ID fallback, and explicit model selection.
   - Non-secret routing metadata (`provider`, `customBaseUrl`, `customSelectedModel`, `discoveredModels`) is stored locally in IndexedDB so Custom Provider requests route locally without ever storing API keys in the browser.
   - Enforces strict HTTPS-only URL validation, blocks loopback/RFC1918/link-local/metadata IPs syntactically and after DNS lookup, disables upstream redirects (`redirect: 'error'`), and runs a separate per-host concurrency limiter (`CustomProviderLimiter`) independent from Gemini quota caps.

## Multi-Generation Gemini Model Pool (`src/config/aiGovernanceConfig.ts`)
Conservative operating safety caps default to **80%** of supplied reference limits (never consuming 100% of supplied limits) and are configurable via environment variables (`MERIDIAN_GEMINI_ENABLE_MODELS`, `MERIDIAN_GEMINI_DISABLE_MODELS`, `MERIDIAN_GEMINI_SAFETY_MARGIN`, and per-model `MERIDIAN_<MODEL_ID>_<RPM|TPM|RPD>_CAP`) without modifying feature code:

| Model | Model ID | Generation | Class | Status | Supplied (RPM / TPM / RPD) | Default Operating Cap (80%) | Allowed Task Classes |
|---|---|---:|---|---|---:|---:|---|
| Gemini 3.8 Flash | `gemini-3.8-flash` | 3.8 | Flash | Verified & Enabled *(auto-failover on 503/timeout)* | 5 / 250,000 / 20 | 4 / 200,000 / 16 | Complex, Standard, Light |
| Gemini 3.6 Flash | `gemini-3.6-flash` | 3.6 | Flash | Verified & Enabled | 5 / 250,000 / 20 | 4 / 200,000 / 16 | Complex, Standard, Light |
| Gemini 3.5 Flash Lite | `gemini-3.5-flash-lite` | 3.5 | Flash Lite | Verified & Enabled | 15 / 250,000 / 500 | 12 / 200,000 / 400 | Light, Standard |
| Gemini 3.1 Flash Lite | `gemini-3.1-flash-lite` | 3.1 | Flash Lite | Verified & Enabled | 15 / 250,000 / 500 | 12 / 200,000 / 400 | Light, Standard |
| Gemini 2.5 Flash | `gemini-2.5-flash` | 2.5 | Flash | **Disabled by default** *(live API returned 404; env-toggleable)* | 5 / 250,000 / 20 | 4 / 200,000 / 16 | Complex, Standard, Light |
| Gemini 2.5 Flash Lite | `gemini-2.5-flash-lite` | 2.5 | Flash Lite | **Disabled by default** *(live API returned 404; env-toggleable)* | 10 / 250,000 / 20 | 8 / 200,000 / 16 | Light only |
| Gemini 3 Flash (Preview) | `gemini-3-flash-preview` | 3.0 | Flash | **Disabled by default** (preview) | 5 / 250,000 / 20 | 4 / 200,000 / 16 | Complex, Standard, Light |

## Local-First Routing Architecture (`src/domain/aiRouting.ts`, `src/application/localRoutingService.ts`, `src/infrastructure/ai/dexieRoutingStore.ts`)
- **Primary Routing Runs Locally on the User's Device**:
  - `LocalAIRoutingService` selects models using weighted multi-generation distribution based on task complexity (`light`, `standard`, `complex`), required capabilities (vision, structured JSON, streaming), remaining RPM/TPM/RPD headroom, recent model health/latency, and anti-concentration recency damping.
  - **Light tasks** (`short_summary`, `basic_classification`, `habit_feedback`, `social_roleplay_turn`): prefer the Flash Lite pool across active generations (`3.5` / `3.1`) to preserve scarce Flash RPD.
  - **Standard tasks** (`daily_plan_generator`, `goal_breakdown`, `workout_recommendation`, `food_photo_analysis`, `outfit_feedback`, `personal_coach_chat`, `social_session_feedback`): distribute smoothly across active Flash (`3.8`, `3.6`) and capable 3.x Flash Lite (`3.5`, `3.1`) models.
  - **Complex tasks** (`weekly_progress_review` or explicit `complexityOverride: 'complex'`): strictly use Flash-class models across generations and **never downgrade to Flash Lite**.
- **Persistent IndexedDB State & Multi-Tab Coordination**:
  - Schema v3 of `MeridianDatabase` adds `aiModelStates`, `aiRoutingHistory` (bounded to 200 entries), and `aiLocalConfig` (strictly non-secret metadata).
  - `DexieLocalRoutingStore` coordinates simultaneous requests and multiple browser tabs via `navigator.locks.request('vossan-ai-router-lock', { mode: 'exclusive' })` (with in-process mutex fallback), Dexie `readwrite` transactions, and `BroadcastChannel('vossan-ai-router')`.
  - Daily RPD counters reset strictly at midnight Pacific Time (`America/Los_Angeles`, DST-safe).
- **Model Health, Fallback & Recovery**:
  - Tracks per-model success count, auth errors, 404 errors, 429 errors, 5xx errors, rolling failure rate, and moving-average latency.
  - Never permanently disables a model after a single transient error; temporary disable triggers after 3 consecutive 5xx failures or a 404 response with controlled exponential recovery windows.
  - On pre-response failure (429 / 404 / 5xx / 504 timeout), `AIService` reconciles local cooldown/health state and falls back cleanly to the next eligible model (never downgrading Complex tasks to Lite).

## AI Coach Dual-Model Routing (`gemini-decision-1` + Generative Pool)
For free-form AI Coach conversations (`personal_coach_chat`), Vossan AI uses a local-first dual-model architecture while keeping all other capabilities on standard local complexity routing:
1. **Remote Fast Classification (`gemini-decision-1`, Gemini Decisions API `v1beta`)**:
   - The client builds a compact, non-PII classification payload (current message, recent compact turn summaries, and privacy-filtered boolean context overview) via `buildDecisionClassificationInput` and calls `POST /api/ai/decision`.
   - The server calls `ai.decisions.create` using `apiVersion: 'v1beta'` and bare `model: 'gemini-decision-1'` with a single batched request combining `choice` (`intent`, `response_style`, `capability_tier`), `score` (`complexity`), and `noul` (`needs_history`, `needs_goals_habits`, `needs_records`, `needs_retrieval`) questions (`totalOutputTokens: 0`).
   - Independent Decision 1 quota limits (default 80% caps: `24 RPM / 200,000 TPM / 400 RPD`, `4000ms` timeout) are tracked separately from Flash / Flash Lite counters, with identical-request TTL caching and in-flight deduplication in `AIService`.
2. **Local-First Evaluation & Generative Structured Turn**:
   - `evaluateDecision1Classification` (`src/domain/aiRouting.ts`) evaluates Decision 1 probabilities and confidence thresholds locally on-device. Low confidence, timeouts, malformed payloads, or Decision 1 quota exhaustion trigger conservative local fallback without blocking the conversation and without pretending Decision 1 succeeded.
   - `PersonalContextEngine` and `LocalAIRoutingService.acquireGeminiCoachRoute` slice conversation history, include only needed privacy-permitted Vossan AI modules, and dynamically select a verified generative model from `GEMINI_MODEL_POOL` (never hardcoding model IDs in UI/feature code and never downgrading complex reasoning to Flash Lite).

## Minimal Server-Side Final Safety Boundary (`src/server/ai/quotaManager.ts`, `src/server/ai/providerPipeline.ts`, `server.ts`)
- Protects API credentials strictly in server RAM (`ServerCredentialVault`).
- Validates request payloads and enforces the centralized Gemini model allowlist (rejects unauthorized, deprecated, or disabled models with HTTP `404 MODEL_UNAVAILABLE`).
- Guards live upstream generation (`20s` timeout) and connection tests (`15s` timeout) on the server, normalizing timeouts cleanly to HTTP `504 TIMEOUT` so the client router can fail over to a healthy sibling model.
- Enforces independent per-model server-side final safety RPM/TPM/RPD limits and forwards requests directly to the client's locally selected model **without silently overriding it** during normal operation.
- Returns normalized responses, `usage` metadata (`promptTokens`, `completionTokens`, `totalTokens`), and `retryAfterMs` so the client reconciles local counters accurately.

## Important Quota Scope & Deployment Caveats
1. **Device-Specific Local Counters + Server Final Safety Net**: Local IndexedDB quota counters are device/browser-profile specific. If a user clears browser storage or shares an API key across multiple devices, the server-side `GeminiQuotaManager` acts as an independent final safety boundary, and any server `429` immediately synchronizes a cooldown back into the client's local router.
2. **Google Project-Level & Account-Level Limits**: Supplied per-model RPM/TPM/RPD defaults are reference figures; Google may enforce additional project-level, account-level, or regional limits on the user's Google Cloud project.
3. **Single-Instance Server State**: Both `ServerCredentialVault` (24-hour TTL) and server-side safety counters live in process memory on single-instance deployments; multi-instance deployments should back them with a shared encrypted store and Redis-backed atomic counters.
