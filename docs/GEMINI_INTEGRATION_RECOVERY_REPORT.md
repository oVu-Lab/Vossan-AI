# Vossan Gemini Integration Recovery Report

- **Date**: 2026-12-02
- **Release Status**: **NOT READY — DO NOT DEPLOY**
- **Overall Recovery Status**: **PARTIAL** (all code fixes, deterministic unit/integration tests, and headless Chromium UI tests **PASS**; real live Google Gemini API verification is **BLOCKED** because no test `GEMINI_API_KEY` is present in this environment)

---

## 1. Root Causes

1. **Missing disclosure dialog on onboarding and broken consent handoff on Test Connection (`AIProviderConnectPanel.tsx`)**:
   - `AIProviderConnectPanel` invoked `services.aiService.testConnection()` without checking or presenting `ThirdPartyAIDisclosureDialog`.
   - On `/onboarding`, `OnboardingPage` renders outside `AppShell`, which was the only listener for `vossan:ai-disclosure-required`. Clicking **Test Connection** threw `ThirdPartyDisclosureRequiredError` and displayed an error instructing the user to review a dialog that never opened.
   - On `/ai-setup`, clicking **Test Connection** flashed a red failure state before opening `AppShell`'s modal and did not resume the test after user confirmation.
   - `handleTestConnection` had no synchronous in-flight ref guard against rapid double clicks before React re-rendered `disabled`.

2. **AI Coach aborted when Decision 1 returned `403 PERMISSION_DENIED` (`src/application/aiService.ts`)**:
   - `AIService.classifyCoachTurnWithCache` rethrew every `AUTH_ERROR` from `/v1beta/decisions`, including `403 PERMISSION_DENIED`. Standard Google AI Studio keys that work on generative endpoints (`:generateContent` / `:streamGenerateContent`) without allowlisted access to `/v1beta/decisions` aborted the entire AI Coach conversation before generation started.

3. **Invalid key and malformed response misclassification (`directBrowserAIProvider.ts`, `aiGateway.ts`)**:
   - `normalizeDirectProviderError` and `normalizeWorkerProviderError` missed Google API key error strings (`API key not valid`, `API_KEY_EXPIRED`, `API key expired`, `API key not found`, `invalid_api_key`, `Incorrect API key`), causing HTTP 400 invalid-key errors to be misclassified as `INVALID_INPUT` instead of `AUTH_ERROR`.
   - Malformed non-JSON HTTP 200 responses in `executeGeminiGenerate` and malformed SSE JSON chunks in `executeGeminiStream` threw raw `SyntaxError`, which was misclassified as `SERVICE_UNAVAILABLE` instead of `INVALID_RESPONSE`.
   - `MODEL_UNAVAILABLE` (404) errors did not identify compatible enabled model alternatives.

4. **HTTP Proxy CSRF and resilience gaps (`httpGeminiProvider.ts`, `worker.ts`)**:
   - Commit `67785b5` enabled `REQUIRE_STRICT_CSRF_TOKEN: "true"` in `wrangler.worker.jsonc`, but unlike `HttpPremiumBackendAdapter`, `HttpGeminiProvider` did not bootstrap a missing CSRF token on cold start or retry once when the Worker rotated the token across the 15-minute bucket on a 403 response.
   - `HttpGeminiProvider.testConnection()` had no `AbortController` timeout, did not catch raw network errors, and returned `status: 'ready'` when a 200 response body failed JSON parsing.
   - `HttpGeminiProvider.generate()` swallowed malformed 200 JSON and returned `{ text: '' }`.
   - `worker.ts` omitted `x-meridian-csrf-token` on the SSE response headers for `POST /api/ai/chat/stream`.

5. **AI Coach UI concurrency and thread-isolation bugs (`AICoachPage.tsx`)**:
   - `runCoachTurn` / `executeCoachTurn` relied only on React `isResponding` state (set after async IndexedDB writes), permitting rapid double submissions.
   - Streaming text and phase indicators were not scoped to `respondingConvId`, so switching threads mid-stream displayed another conversation's stream in the newly selected thread.

---

## 2. Why Test Connection Failed

- In Free local-first mode (`DirectBrowserAIProvider`), clicking **Test Connection** on `/onboarding` always failed because no component handled `vossan:ai-disclosure-required`. On `/ai-setup`, it surfaced a false error before disclosure confirmation and never resumed.
- Invalid Google AI Studio keys returning HTTP 400 `"API key not valid"` were misclassified as `INVALID_INPUT` instead of `AUTH_ERROR`.
- In Server Proxy mode (`HttpGeminiProvider`), cold-start or rotated CSRF tokens failed with `403 AUTH_ERROR` without refresh/retry, and hanging or malformed responses could stall or report `status: 'ready'`.

---

## 3. Why Conversations Failed

- Every AI Coach turn first called Decision 1 (`/v1beta/decisions`). When Google returned `403 PERMISSION_DENIED` for keys without Decision 1 access, `AIService.classifyCoachTurnWithCache` aborted the entire turn before calling `:streamGenerateContent`.
- Malformed SSE chunks were misclassified as `SERVICE_UNAVAILABLE` instead of `INVALID_RESPONSE`.
- Rapid double submissions in `AICoachPage` could duplicate user messages before `isResponding` flipped, and switching threads mid-stream leaked streaming UI across conversations.

---

## 4. Files Changed

- `src/presentation/components/AIProviderConnectPanel.tsx` — Added inline `ThirdPartyAIDisclosureDialog` handling before `testConnection` / `fetchCustomModels`, auto-resume after user consent, and synchronous in-flight ref guards.
- `src/presentation/pages/AICoachPage.tsx` — Added synchronous `turnInFlightRef` duplicate-submission guard, `respondingConvId` scoping for streaming/phase indicators, and error clearing on thread switch.
- `src/application/aiService.ts` — Allowed Decision 1 `403 PERMISSION_DENIED` to fall back gracefully to local classification while keeping `401`, `CANCELLED`, and `UNCONFIGURED` fail-fast.
- `src/infrastructure/ai/directBrowserAIProvider.ts` — Fixed HTTP 400 invalid-key classification, added malformed JSON / SSE `INVALID_RESPONSE` handling, and added compatible model alternative hints on 404 `MODEL_UNAVAILABLE`.
- `src/infrastructure/ai/httpGeminiProvider.ts` — Added `fetchMutatingWithCsrfRetry` (cold-start bootstrap + rotated-token retry for CSRF 403 only), added `AbortController` timeout and network/malformed-JSON handling to `testConnection()`, and added malformed-JSON handling to `generate()`.
- `src/server/cloudflare/aiGateway.ts` — Fixed invalid-key phrase matching and malformed JSON `INVALID_RESPONSE` handling.
- `src/server/cloudflare/worker.ts` — Included `x-meridian-csrf-token` on `POST /api/ai/chat/stream` SSE response headers.
- `src/infrastructure/ai/geminiIntegrationRecovery.test.ts` — Added 13 unit and integration regression tests.
- `package.json` — Registered `src/infrastructure/ai/geminiIntegrationRecovery.test.ts` in `npm test` and `npm run test:worker`.
- `e2e/scenario-gemini-recovery.mjs` — Added headless Chromium browser E2E verification for Test Connection and AI Coach conversations.

---

## 5. API Key Compatibility Findings

- **Status**: **PASS**
- `validateGeminiApiKeyFormat` (`src/domain/aiContracts.ts`) enforces only minimal structural sanity bounds (length 10–512, printable ASCII, no whitespace, no URLs, no placeholder strings) and **does not enforce a legacy `AIza` prefix**.
- Both `AQ.` (current Google AI Studio format) and `AIza` (legacy format) keys are accepted and transmitted strictly in the `x-goog-api-key` HTTP header, never in URLs, query parameters, logs, or screenshots.
- Authenticity is determined by actual provider responses.

---

## 6. Model Configuration Findings

- **Status**: **PASS**
- Centralized pool in `src/config/aiGovernanceConfig.ts` defines verified enabled models (`gemini-3.8-flash`, `gemini-3.6-flash`, `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`) and keeps unavailable models (`gemini-2.5-flash`, `gemini-2.5-flash-lite`, `gemini-3-flash-preview`) disabled by default.
- No model IDs were invented or silently replaced.
- When a requested model returns 404 `MODEL_UNAVAILABLE`, the error now identifies compatible enabled alternatives without mutating user configuration.

---

## 7. CSRF and HTTP Client Compatibility Findings

- **Status**: **PASS**
- Free local-first requests (`DirectBrowserAIProvider`) go directly from the browser to `https://generativelanguage.googleapis.com` and **never** attach Vossan CSRF headers (`x-meridian-csrf-token` or `X-Meridian-AI-Request`).
- Explicit server-proxy requests (`HttpGeminiProvider`) attach `x-meridian-csrf-token` only to Vossan Worker `/api/ai/*` endpoints, bootstrap the token on cold-start 403, and retry once when the Worker rotates the token, without retrying Turnstile or eligibility 403 responses.
- Strict CSRF enforcement remains enabled (`REQUIRE_STRICT_CSRF_TOKEN: "true"`), with no broad endpoint exemptions added.
- Existing CSRF browser E2E suite preserved: **33/33 PASS**.

---

## 8. Tests Added

1. `src/infrastructure/ai/geminiIntegrationRecovery.test.ts` (13 deterministic mocked tests):
   - `AQ.` and `AIza` key acceptance, header-only auth, no URL leakage, no Vossan CSRF header on direct Google calls.
   - Missing key (`unconfigured`), HTTP 400 `"API key not valid"` (`auth_error`), unsupported model 404 (`model_unavailable` + alternative hint), daily quota (`quota_exhausted`), network failure (`service_unavailable`), timeout (`timeout`), and malformed non-JSON 200 response (`invalid_response`).
   - Multi-turn streaming with preserved system instruction and `user`/`model` history order.
   - Malformed SSE chunk JSON and empty stream rejection (`INVALID_RESPONSE`).
   - Decision 1 `403 PERMISSION_DENIED` graceful fallback to local classification.
   - `HttpGeminiProvider` cold-start CSRF bootstrap, rotated CSRF token single retry, and malformed 200 JSON rejection.
2. `e2e/scenario-gemini-recovery.mjs` (6 headless Chromium browser checks against `dist/` with Playwright route-level Gemini mock):
   - Gemini 18+ eligibility confirmation on `/ai-setup`.
   - `AQ.` key entry, disclosure dialog gating (0 requests before consent), Test Connection loading termination, connected state, and header-only / CSRF-isolated request verification.
   - AI Coach first turn with Decision 1 403 fallback and streamed response rendering.
   - AI Coach follow-up turn verifying preserved conversation history.
   - Page reload persistence of conversation and messages.
   - Failed stream error display and loading state termination.

---

## 9. Exact Test Results

| Check | Command | Result | Status |
| :--- | :--- | :--- | :--- |
| Unit & Integration Suite | `npm test` | 554/554 passed (0 failed) | **PASS** |
| Worker Suite | `npm run test:worker` | 121/121 passed (0 failed) | **PASS** |
| TypeScript Check | `npm run typecheck` | 0 errors | **PASS** |
| Worker Config Check | `npm run worker:config:check` | Validated (D1, 3 DOs, 3 rate limits, migrations) | **PASS** |
| Worker Bundle Check | `npm run worker:bundle:check` | Bundled in 84ms | **PASS** |
| Ads Config Check | `npm run ads:config:check` | Valid (slots=0, ads disabled) | **PASS** |
| Architecture Check | `npm run test:architecture` | 0 circular deps, 0 layer violations, 0 hardcoded feature models | **PASS** |
| Production Build | `npm run build` | Built cleanly in 1.59s | **PASS** |
| Gemini Browser E2E (Mocked Provider) | `node e2e/scenario-gemini-recovery.mjs` | 6/6 passed | **PASS** |
| CSRF Browser E2E | `node e2e/scenario-csrf.mjs` | 33/33 passed | **PASS** |
| Real Live Gemini API Verification | `MERIDIAN_RUN_REAL_AI_TESTS=1 npm run test:real-ai` | `GEMINI_API_KEY` is unset; no `.env` or `.env.local` in workspace | **BLOCKED / NOT RUN** |

---

## 10. Browser Verification Results

- **Status**: **PASS (Mocked Provider Boundary)** / **BLOCKED (Live Google Gemini API)**
- Verified in local headless Chromium (`159.0.8154.6`) serving the real compiled `dist/` bundle via `e2e/scenario-gemini-recovery.mjs`:
  1. `/ai-setup` 18+ eligibility confirmation: **PASS**
  2. `AQ.` key entry -> disclosure modal (0 outbound calls before consent) -> Test Connection -> connected status + loading terminated + header-only auth + no Vossan CSRF header: **PASS**
  3. `/coach` first message with Decision 1 403 fallback -> streamed Gemini reply rendered: **PASS**
  4. `/coach` follow-up message -> conversation history preserved: **PASS**
  5. `/coach` page reload -> persisted conversation and messages intact: **PASS**
  6. `/coach` simulated 503 failure -> clear error state rendered and loading terminated: **PASS**
- CSRF browser E2E (`e2e/scenario-csrf.mjs`): **33/33 PASS**.

---

## 11. Whether a Real Gemini API Request Succeeded

- **Status**: **BLOCKED / NOT RUN**
- No `GEMINI_API_KEY` environment variable, `.env`, or `.env.local` file is present in this environment.
- No live request was sent to Google's production Gemini API, and mocked tests are **not** counted as live provider verification.
- To execute live provider verification once a valid non-production test key is available, run:
  - `MERIDIAN_RUN_REAL_AI_TESTS=1 GEMINI_API_KEY=<test_key> npm run test:real-ai`
  - Plus a manual or Playwright live check in `/ai-setup` and `/coach`.

---

## 12. Remaining Limitations

1. **Live Google Gemini API verification is still required** with a real Google AI Studio `AQ.` test key to confirm live model availability (`gemini-3.8-flash`, `gemini-3.6-flash`, `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`) and live streaming/Test Connection latency against Google's current production endpoints.
2. **Release status remains NOT READY — DO NOT DEPLOY** until live provider verification and remaining release blockers are cleared.
