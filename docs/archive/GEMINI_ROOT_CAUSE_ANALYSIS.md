# Vossan AI — Gemini Integration Deep Root Cause Analysis

- **Date**: 2026-12-02
- **Baseline Audited**: `HEAD` (`bf5f373 emergency fix`)
- **Release Status**: **NOT READY — DO NOT DEPLOY**
- **Severity**: P0 — Core AI Product Functionality Defect

---

## 1. Executive Summary

Following the initial recovery commit (`bf5f373`), manual user testing confirmed that Google Gemini integration still failed in real usage. A full end-to-end runtime audit and reproduction pass against the unmodified `bf5f373` build uncovered **9 concrete, reproducible defects** across the browser UI, disclosure/eligibility gate, direct Gemini REST/SSE transport, local routing state, and Cloudflare Worker / Express proxy pipelines.

Every failure below was reproduced directly against the unmodified `bf5f373` runtime (5 in headless Chromium against the compiled `dist/` bundle and 4 in Node runtime checks) before any repair code was written.

---

## 2. Why the Previous Recovery (`bf5f373`) Did Not Solve the Problem

Commit `bf5f373` repaired real defects (the missing onboarding disclosure dialog, Decision 1 `403 PERMISSION_DENIED` abort, HTTP 400 `"API key not valid"` misclassification, `HttpGeminiProvider` CSRF cold-start/rotation handling, and basic `AICoachPage` double-submit protection). However, it left deeper runtime defects unresolved because its verification harness did not exercise real Gemini 3.x response shapes or realistic user interaction sequences:

1. **Synthetic mocks omitted Gemini 3.x thinking parts**: `bf5f373`'s unit and Chromium mocks returned plain `{ parts: [{ text: "..." }] }` objects, never `{ thought: true, text: "..." }` parts emitted by real Gemini 3.x thinking models (`thinkingConfig: { thinkingLevel: 'LOW' }`).
2. **E2E tests always clicked the hidden secondary Save button**: `bf5f373`'s browser script explicitly clicked `[data-testid="save-gemini-provider-declaration"]` before clicking Test Connection, masking the silent disabled-button dead-end when users check the 18+ box or paste a key and click Test Connection directly.
3. **E2E prompts were short (<200 chars)**: Short single-sentence test prompts never crossed the 6,000-character truncation ceiling in `streamChat` (`m.content.slice(0, 6_000)`), which silently destroys multi-turn AI Coach prompts.
4. **Mocks sent single-line SSE frames and never rejected `thinkingConfig`**: Multi-line SSE `data:` frames and HTTP 400 `INVALID_ARGUMENT` responses rejecting `thinkingConfig` were never exercised.
5. **Worker/Express proxy `streamChat` was never tested with `jsonMode: true`**: Structured AI Coach streaming through `HttpGeminiProvider` -> `/api/ai/chat/stream` -> `WorkerAIGateway` / `providerPipeline.ts` was not exercised end-to-end.

---

## 3. Exact User-Facing Failures Reproduced & Root Causes

### Root Cause 1 (Critical): Gemini 3.x Thinking Parts (`part.thought === true`) Break Strict Coach JSON & Structured Generation
- **User-Facing Failure**: Opening AI Coach (`/coach`) and sending any message with a real Gemini 3.x thinking model failed both the primary streamed turn and the correction retry, displaying `"AI Coach request failed — We couldn't complete this request. Your conversation is saved. Please try again."`
- **Reproduced On `bf5f373`**: Chromium repro `2_gemini3_thought_parts_break_coach` (`reproduced: true`, `generateCorrectionCalled: true`) and Node repro `9_worker_gateway_leaks_thought_parts_into_json` (`"INTERNAL_THOUGHT_LEAK {\"ok\":true}"`).
- **Exact Code Locations**:
  - `src/infrastructure/ai/directBrowserAIProvider.ts` (`executeGeminiGenerate`, `executeGeminiStream`)
  - `src/server/cloudflare/aiGateway.ts` (`executeGeminiGenerate`, `executeGeminiStream`)
- **Mechanism**: Both adapters sent `generationConfig.thinkingConfig = { thinkingLevel: 'LOW' }` for all enabled Gemini 3.x models (`gemini-3.8-flash`, `gemini-3.6-flash`, `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`), yet concatenated all `part.text` entries blindly without checking `part.thought === true` (unlike Google's `@google/genai` SDK in `node_modules/@google/genai/dist/index.cjs:4427`). Any thinking prose emitted before the JSON answer violated `parseStrictJsonWithSchema` (`!trimmed.startsWith('{')`) on both the streamed attempt and the `generateRawJson` correction retry.

### Root Cause 2 (Critical): Test Connection Dead-End & Contradictory UI State in `AIProviderConnectPanel`
- **User-Facing Failure**: On `/ai-setup` and `/onboarding` Stage B, pasting a valid API key caused Step 2 to show `"Ready to test"`, yet Step 3's **Test Connection** button was silently disabled (`disabled={testing || !geminiEligibility.allowed}`) with zero explanation near Step 3. Even checking the 18+ checkbox left Test Connection completely dead unless the user also clicked the separate secondary `"Save Gemini Eligibility"` button.
- **Reproduced On `bf5f373`**: Chromium repro `1_test_connection_dead_end_with_ready_badge` (`readyBadgeVisible: true`, `testBtnDisabled: true`).
- **Exact Code Locations**:
  - `src/presentation/components/AIProviderConnectPanel.tsx` (Step 2 badge, Step 3 button `disabled`, missing stale-response sequence guard, missing status clear on new test)
- **Additional Related UI/Gate Defects**:
  - **Legacy eligibility key mismatch** (`src/application/aiDisclosureGate.ts:87`, Node repro `6_legacy_gemini_key_mismatch_in_gate`): `getProviderEligibility('gemini:google')` and `AIProviderConnectPanel` both read legacy `providerEligibility.gemini`, enabling the UI, while `evaluateAIProviderEligibility` read only `this.providerEligibility[providerKey]` and immediately threw `EligibilityError('PROVIDER_AGE_RESTRICTED')`.
  - **Stale async test responses**: Editing the key or switching providers while a Test Connection request was in flight could let an older response overwrite `connectionStatus`.
  - **Missing Onboarding Stage C disclosure listener** (`src/presentation/pages/OnboardingPages.tsx`): `OnboardingPage` renders outside `AppShell`, so resuming Calibration Stage C without active disclosure consent dispatched an unhandled `vossan:ai-disclosure-required` event.

### Root Cause 3 (Critical): 6,000-Character Truncation Destroys Multi-Turn Follow-Up Prompts
- **User-Facing Failure**: In multi-turn AI Coach conversations where serialized history + latest message exceeded 6,000 characters, follow-up turns either silently lost the user's latest message and the `Return ONLY raw JSON matching schemaVersion "1.0"` instruction (Direct Browser mode), or failed with HTTP 400 `INVALID_INPUT` (Worker proxy mode).
- **Reproduced On `bf5f373`**: Chromium repro `4_prompt_truncated_at_6000_chars` (`sentLength: 6000`, `containsTailMarker: false`, `containsJsonFooter: false`) and Node repro `7_worker_stream_schema_rejects_jsonMode_and_long_prompt` (`longPromptAccepted: false`).
- **Exact Code Locations**:
  - `src/infrastructure/ai/directBrowserAIProvider.ts` (`executeGeminiStream`, `executeCustomStream`: `m.content.slice(0, 6_000)`)
  - `src/server/cloudflare/aiGateway.ts` (`executeGeminiStream`, `executeCustomStream`: `m.content.slice(0, 6_000)`)
  - `src/server/ai/providerPipeline.ts` (`executeGeminiStream`, `executeCustomStream`: `m.content.slice(0, 6000)`)
  - `src/server/security/policyRegistry.ts` (`maxChatTurnChars: 6_000`) & `src/server/security/requestSchemas.ts` (`ChatStreamRequestSchema`)
- **Mechanism**: `CoachActionService` and `AIService.generateCoachStructuredTurn` send the formatted conversation history and closing JSON directive as a single `messages: [{ role: 'user', content: prompt }]` payload. Slicing from index 0 to 6,000 chopped off the tail containing the newest user message and schema footer.

### Root Cause 4 (Critical): `thinkingConfig` HTTP 400 Aborts Connection Test & Truncated Model Candidate Pool
- **User-Facing Failure**: If the first candidate Gemini model rejected `thinkingConfig` with HTTP 400 (`INVALID_ARGUMENT`), `DirectBrowserAIProvider.testConnection` aborted immediately with `invalid_input` without retrying without `thinkingConfig` or trying remaining enabled models. Furthermore, `pickTestGeminiModelCandidates()` sliced to `.slice(0, 3)`, omitting the 4th enabled model (`gemini-3.6-flash`). In `WorkerAIGateway.testGeminiConnection`, only a single model from `/quota/test-model` was tried with zero fallback.
- **Reproduced On `bf5f373`**: Node repro `8_thinkingConfig_400_aborts_testConnection` (`connected: false`, `status: "invalid_input"`, `calls: 1`).
- **Exact Code Locations**:
  - `src/infrastructure/ai/directBrowserAIProvider.ts` (`pickTestGeminiModelCandidates`, `executeGeminiGenerate`, `executeGeminiStream`)
  - `src/server/cloudflare/aiGateway.ts` (`testGeminiConnection`, `executeGeminiGenerate`, `executeGeminiStream`)

### Root Cause 5 (Critical): Worker & Express Proxy Streaming Dropped `jsonMode`, Lacked SSE Safety/Error Parsing
- **User-Facing Failure**: When running through `HttpGeminiProvider` -> `/api/ai/chat/stream` -> Cloudflare Worker (`worker.ts` / `aiGateway.ts`) or Express (`server.ts` / `providerPipeline.ts`), structured AI Coach streams omitted `jsonMode: true` (`responseMimeType: 'application/json'`), allowing Gemini to return prose or markdown-fenced JSON that fails strict `CoachActionEnvelopeSchema` parsing. Additionally, `ChatStreamRequestSchema` (`.strict()`) rejected `jsonMode` outright.
- **Reproduced On `bf5f373`**: Node repro `7_worker_stream_schema_rejects_jsonMode_and_long_prompt` (`jsonModeAccepted: false`).
- **Exact Code Locations**:
  - `src/infrastructure/ai/httpGeminiProvider.ts` (`streamChat`)
  - `src/server/security/requestSchemas.ts` (`ChatStreamRequestSchema`)
  - `src/server/cloudflare/worker.ts` (`POST /api/ai/chat/stream`)
  - `src/server/cloudflare/aiGateway.ts` (`streamChat`, `executeGeminiStream`, `executeCustomStream` — also lacked `try/catch` around `JSON.parse` and lacked `promptFeedback.blockReason` / `finishReason` safety checks)
  - `server.ts` & `src/server/ai/providerPipeline.ts` (`streamChat`, `executeGeminiStream`, `executeCustomStream`)

### Root Cause 6 (High): Line-by-Line SSE Parsing Broke Multi-Line `data:` Frames
- **User-Facing Failure**: Any Gemini SSE event split across multiple `data:` lines failed JSON parsing and surfaced `"AI Coach request failed"`.
- **Reproduced On `bf5f373`**: Chromium repro `3_multiline_sse_fails` (`reproduced: true`).
- **Exact Code Locations**:
  - `src/infrastructure/ai/directBrowserAIProvider.ts` (`executeGeminiStream`: split on `\n` instead of `\r?\n\r?\n`)
  - `src/server/cloudflare/aiGateway.ts` (`executeGeminiStream`: split on `\n` instead of `\r?\n\r?\n`)

### Root Cause 7 (High): Stale IndexedDB Model Cooldowns & Decision 1 Eligibility Swallowing
- **User-Facing Failure**: After updating or verifying a working Gemini API key in `/ai-setup`, stale 30–60 minute `disabledUntilMs` / `cooldownUntilMs` / `dailyExhaustedDateKey` entries persisted in IndexedDB (`aiModelStates`) from earlier failures with a broken or exhausted key could continue blocking AI Coach turns. Additionally, `AIService.classifyCoachTurnWithCache` caught `EligibilityError` and `ThirdPartyDisclosureRequiredError` and misrecorded them as Decision 1 server errors.
- **Exact Code Locations**:
  - `src/application/localRoutingService.ts`
  - `src/application/aiService.ts` (`saveConfig`, `testConnection`, `classifyCoachTurnWithCache`)

### Root Cause 8 (High): Opaque Error Presentation Hid Actionable Failure Categories
- **User-Facing Failure**: `formatUserFacingAIError` collapsed `MODEL_UNAVAILABLE`, `INVALID_RESPONSE`, `SERVICE_UNAVAILABLE`, and `INVALID_INPUT` into identical generic copy (`"We couldn't complete this request"` / `"We couldn't verify your AI connection"`), and grouped `QUOTA_EXHAUSTED` with transient `RATE_LIMITED`. Users could not distinguish network/CORS reachability issues, unavailable models, daily quota exhaustion, or malformed responses.
- **Exact Code Location**: `src/domain/aiErrorPresentation.ts`

### Root Cause 9 (High): `AICoachPage` Cross-Thread Error Leakage, Missing Setup Action, and Regenerate History Ordering
- **User-Facing Failure**:
  1. Switching conversations while a turn failed caused Conversation A's error banner to appear inside Conversation B (`lastError` was not scoped to `convId`).
  2. Authentication and eligibility failures in `/coach` only offered `"Try again"` with no navigation link to `/ai-setup`.
  3. Clicking **Regenerate** on an already-answered thread left the previous assistant reply at the end of `historyTurns` instead of slicing to the latest user message.
- **Reproduced On `bf5f373`**: Chromium repro `5_error_leaks_across_conversation_switch` (`reproduced: true`).
- **Exact Code Location**: `src/presentation/pages/AICoachPage.tsx`

---

## 4. Browser vs. Worker Transport & CORS Architecture Notes

- **Free Local-First Mode (Default)**: `src/bootstrap/container.ts` wires `DirectBrowserAIProvider` (`effectiveAiTransport === 'direct_browser'`). API keys are stored locally in browser storage (`meridian.local.ai.config.v1`), sent directly to `https://generativelanguage.googleapis.com/v1beta` via `x-goog-api-key` (never in URLs, logs, or with Vossan CSRF headers), and make **0** requests to Vossan Worker `/api/*` endpoints. `public/_headers` and `src/server/security/securityHeaders.ts` permit `connect-src https://generativelanguage.googleapis.com`.
- **Direct Browser CORS / Network Blocker Risk**: Because direct browser requests trigger a CORS preflight for the `x-goog-api-key` header, browser privacy extensions, corporate proxies, or upstream Google CORS policy changes on a user's browser environment can block direct `fetch()` calls. Per Vossan's local-first invariant, `DirectBrowserAIProvider` never silently falls back to Vossan Workers; `SERVICE_UNAVAILABLE` now presents a distinct consumer-safe message pointing users to check connectivity or browser network blockers.
- **Explicit Server Proxy Mode (`HttpGeminiProvider`)**: Available when explicitly selected (`effectiveAiTransport === 'explicit_server_proxy'`). Routes through `/api/ai/*` with strict same-origin cookies, HMAC-bound `x-meridian-csrf-token` (with cold-start bootstrap and single rotated-token retry, never retrying Turnstile/eligibility 403s), and Turnstile enforcement.
