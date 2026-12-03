# Vossan AI — Gemini Integration Repair Report

- **Date**: 2026-12-02
- **Release Status**: **NOT READY — DO NOT DEPLOY**
- **Overall Verification Status**: **PARTIAL** — All code repairs, unit/integration suites, Worker checks, production build, CSRF E2E (33/33), and mocked-provider headless Chromium E2E checks (9/9) **PASS**; real live Google Gemini API verification is **BLOCKED** because `GEMINI_API_KEY` is unset in this environment.

---

## 1. Summary of Repairs Implemented

### 1.1 Direct Browser Gemini Provider (`src/infrastructure/ai/directBrowserAIProvider.ts`)
- **Excluded Gemini 3.x thinking parts**: Added `extractGeminiVisibleText(parts)` skipping `part.thought === true` in both `executeGeminiGenerate` and `executeGeminiStream` (matching `@google/genai` SDK behavior) so internal reasoning prose never corrupts strict `CoachActionEnvelopeSchema` JSON or visible replies.
- **Proper SSE event-frame parsing**: Replaced line-by-line `buffer.split('\n')` with SSE frame splitting (`/\r?\n\r?\n/`) and multi-line `data:` joining (`extractSseFrameData`) plus EOF tail flushing.
- **`thinkingConfig` compatibility & graceful 400 retry**: Used `thinkingLevel: 'MINIMAL'` for `short_summary` / dialogue on `supportsMinimalThinking` models, and added a single automatic retry without `thinkingConfig` if Google returns HTTP 400 rejecting `thinkingConfig` / `thinkingLevel`.
- **Full enabled model fallback during `testConnection`**: Removed `.slice(0, 3)` in `pickTestGeminiModelCandidates()` so all enabled pool candidates (`gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`, `gemini-3.8-flash`, `gemini-3.6-flash`) are tried on fallback-eligible errors (`404`, `503`, timeout, `429` rate limit).
- **Removed destructive 6,000-char tail truncation**: Raised single-turn stream cap to `36_000` characters (`capStreamMessagePreservingTail`) in both `executeGeminiStream` and `executeCustomStream`, preserving the latest user turn and JSON format instruction footer.

### 1.2 Worker & Express Server Proxy Parity
- **`src/infrastructure/ai/httpGeminiProvider.ts`**: Forwarded `jsonMode` on `POST /api/ai/chat/stream`; preserved cold-start CSRF bootstrap, single rotated-token retry, and strict non-retry for Turnstile/eligibility 403s.
- **`src/server/security/policyRegistry.ts` & `src/server/security/requestSchemas.ts`**: Added optional `jsonMode` to `ChatStreamRequestSchema` and raised `maxChatTurnChars` to `36_000` (aligned with `maxPromptChars`) while retaining the `maxTotalChatChars: 48_000` total-conversation cap and strict schema validation.
- **`src/server/cloudflare/worker.ts`**: Forwarded `jsonMode` into `gateway.streamChat(...)` while keeping strict CSRF verification and `x-meridian-csrf-token` SSE response headers intact.
- **`src/server/cloudflare/aiGateway.ts`**:
  - Added `extractGeminiVisibleText` (skipping `part.thought === true`), `promptFeedback.blockReason` / safety `finishReason` checks, multi-line SSE frame parsing, `try/catch` malformed SSE JSON mapping (`INVALID_RESPONSE`), `thinkingConfig` HTTP 400 single retry, and `36_000`-char tail-preserving cap across `executeGeminiGenerate`, `executeGeminiStream`, and `executeCustomStream`.
  - Forwarded `jsonMode` to `generationConfig.responseMimeType = 'application/json'` (Gemini) and `response_format: { type: 'json_object' }` (Custom).
  - Upgraded `testGeminiConnection` to try enabled fallback candidates (`flash_lite` then `flash`) on `MODEL_UNAVAILABLE` / `SERVICE_UNAVAILABLE` / `TIMEOUT` / `RATE_LIMITED`.
- **`server.ts` & `src/server/ai/providerPipeline.ts`**: Forwarded `jsonMode` through `/api/ai/chat/stream` -> `streamChat` -> `executeGeminiStream` / `executeCustomStream` and raised single-turn slice cap from `6_000` to `36_000` (tail-preserving).

### 1.3 Eligibility Gate, Routing Recovery & Error Classification
- **`src/application/aiDisclosureGate.ts`**: Fixed `evaluateAIProviderEligibility` to call `this.getProviderEligibility(providerKey)` so legacy `providerEligibility.gemini` records match `AIProviderConnectPanel` instead of throwing `PROVIDER_AGE_RESTRICTED`.
- **`src/application/localRoutingService.ts` & `src/application/aiService.ts`**:
  - Added `clearGeminiHealthCooldowns()` and invoked it when saving a Gemini API key or completing a verified Gemini `testConnection`, preventing stale IndexedDB cooldowns/disables from blocking AI Coach after key updates.
  - Stopped `classifyCoachTurnWithCache` from swallowing `EligibilityError` or `ThirdPartyDisclosureRequiredError` as Decision 1 server errors.
- **`src/domain/aiErrorPresentation.ts`**: Added distinct, consumer-safe messages (`containsTechnicalErrorLeak === false`) for `QUOTA_EXHAUSTED`, `RATE_LIMITED`, `MODEL_UNAVAILABLE`, `INVALID_RESPONSE`, `SERVICE_UNAVAILABLE`, and `INVALID_INPUT` alongside existing `AUTH_ERROR`, `TIMEOUT`, `OFFLINE`, `CANCELLED`, and eligibility messages.

### 1.4 Setup, Onboarding & AI Coach UI
- **`src/presentation/components/AIProviderConnectPanel.tsx`**:
  - Fixed the contradictory `"Ready to test"` badge when `!geminiEligibility.allowed`.
  - Replaced the silently disabled Test Connection button with an active handler that: (a) if the user already ticked the 18+ checkbox, persists the verified declaration and continues into disclosure + connection test; (b) if not checked, scrolls to and focuses the 18+ checkbox with a clear alert and 0 outbound calls.
  - Added `testRequestSeqRef` stale-response guard (incremented on key edit, key clear, provider switch, and new test start) and cleared previous `connectionStatus` while a new test is in flight.
  - Queried the authoritative `aiDisclosureGate` directly in `executeTestConnection` to prevent stale React closures without weakening enforcement.
- **`src/presentation/pages/AICoachPage.tsx` & `src/presentation/design-system/primitives.tsx`**:
  - Scoped error banners to `errorState.convId === activeConvId` so switching threads never leaks errors across conversations.
  - Added an optional `action` slot to `ErrorState` and wired an `"Open AI Setup"` action button on authentication and eligibility errors in `/coach`.
  - Fixed **Regenerate** (`skipUserPersist: true`) to slice history up to the latest user turn instead of leaving the previous assistant turn at the end.
- **`src/presentation/pages/OnboardingPages.tsx`**: Added a `vossan:ai-disclosure-required` window listener and inline `ThirdPartyAIDisclosureDialog` so Stage C calibration handles disclosure cleanly outside `AppShell`.

---

## 2. Files Changed

| Layer | File | Purpose |
| :--- | :--- | :--- |
| L0 Domain | `src/domain/aiErrorPresentation.ts` | Distinct consumer-safe messages for every AI failure mode |
| L1 Application | `src/application/aiDisclosureGate.ts` | Legacy `.gemini` eligibility key parity in `evaluateAIProviderEligibility` |
| L1 Application | `src/application/localRoutingService.ts` | `clearGeminiHealthCooldowns()` recovery on key update/test |
| L1 Application | `src/application/aiService.ts` | Clear cooldowns on Gemini key save/test; propagate eligibility/disclosure errors cleanly |
| L2 Infrastructure | `src/infrastructure/ai/directBrowserAIProvider.ts` | Thought-part filtering, SSE framing, `thinkingConfig` 400 retry, 4-model test fallback, 36k tail-preserving cap |
| L2 Infrastructure | `src/infrastructure/ai/httpGeminiProvider.ts` | Forward `jsonMode` on `streamChat` |
| L2 Server / Worker | `src/server/security/policyRegistry.ts` | Align `maxChatTurnChars` (`36_000`) with `maxPromptChars` under `48_000` total cap |
| L2 Server / Worker | `src/server/security/requestSchemas.ts` | Accept optional `jsonMode` in `ChatStreamRequestSchema` |
| L2 Server / Worker | `src/server/cloudflare/worker.ts` | Forward `jsonMode` on `POST /api/ai/chat/stream` |
| L2 Server / Worker | `src/server/cloudflare/aiGateway.ts` | Thought-part filtering, SSE framing, safety checks, `jsonMode`, `thinkingConfig` 400 retry, multi-model `testGeminiConnection` |
| L2 Server / Express | `server.ts` | Forward `jsonMode` on Express `POST /api/ai/chat/stream` |
| L2 Server / Express | `src/server/ai/providerPipeline.ts` | Forward `jsonMode` and raise stream turn cap to `36_000` |
| L3 Presentation | `src/presentation/design-system/primitives.tsx` | Optional `action` prop on `ErrorState` |
| L3 Presentation | `src/presentation/components/AIProviderConnectPanel.tsx` | Eliminate Test Connection eligibility dead-end, add request sequence guard, clear stale status |
| L3 Presentation | `src/presentation/pages/AICoachPage.tsx` | Thread-scoped `errorState`, `"Open AI Setup"` recovery link, Regenerate history fix |
| L3 Presentation | `src/presentation/pages/OnboardingPages.tsx` | Fallback `vossan:ai-disclosure-required` dialog listener for Stage C |
| Tests | `src/infrastructure/ai/geminiIntegrationRecovery.test.ts` | Expanded from 13 to 22 unit/integration regression tests |
| Browser E2E | `e2e/scenario-gemini-recovery.mjs` | Expanded from 6 to 9 headless Chromium E2E checks |

---

## 3. Exact Automated Verification Results

| Check | Command | Exact Result | Status |
| :--- | :--- | :--- | :--- |
| TypeScript Typecheck | `npm run typecheck` | 0 errors | **PASS** |
| Unit & Integration Suite | `npm test` | 563/563 passed (0 failed) | **PASS** |
| Gemini Recovery Unit/Integration Tests | `node --import tsx --test src/infrastructure/ai/geminiIntegrationRecovery.test.ts` | 22/22 passed (0 failed) | **PASS** |
| Worker Backend Suite | `npm run test:worker` | 130/130 passed (0 failed) | **PASS** |
| Architecture & DSM Guard | `npm run test:architecture` | 0 circular deps, 0 layer violations, 0 hardcoded feature models | **PASS** |
| Worker Bundle Check | `npm run worker:bundle:check` | Bundled cleanly (`60ms`, 0 Node built-ins) | **PASS** |
| Worker & Pages Config Check | `npm run worker:config:check` | PASS (DEPLOY-READY config schema) | **PASS** |
| Ads Config Check | `npm run ads:config:check` | PASS (slots=0, ads disabled) | **PASS** |
| Production Build | `npm run build` | Built cleanly (`806ms`) | **PASS** |
| CSRF Browser E2E | `node e2e/scenario-csrf.mjs` | 33/33 passed | **PASS** |
| Gemini Browser E2E (Mocked Provider) | `node e2e/scenario-gemini-recovery.mjs` | 9/9 passed | **PASS** |
| Live Google Gemini API Verification | `MERIDIAN_RUN_REAL_AI_TESTS=1 npm run test:real-ai` | `GEMINI_API_KEY=UNSET`; no `.env`/`.env.local` | **BLOCKED / NOT RUN** |

---

## 4. Remaining Blockers

1. **Real Google Gemini API Verification (`BLOCKED`)**: No test `GEMINI_API_KEY` is configured in this environment (`GEMINI_API_KEY=UNSET`). Mocked unit and Chromium tests do **not** verify live upstream Google Gemini responses, live model availability on the operator's Google Cloud project, or live browser CORS behavior on `generativelanguage.googleapis.com` from a specific user's browser environment.
2. **Release Status**: Remains **NOT READY — DO NOT DEPLOY** until live provider verification with an authorized non-production test key and all remaining release checks are completed.
