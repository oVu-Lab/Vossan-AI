# Vossan AI — Gemini Eligibility Error Messaging & UX Fix Report

- **Date**: 2026-12-02
- **Release Status**: **NOT READY — DO NOT DEPLOY**
- **Scope**: P0 Gemini Eligibility Error Classification, AI Coach Error Presentation, Test Connection UX, and Cross-Layer Eligibility Synchronization

---

## 1. Root Cause

When a user attempted to use Google Gemini without completing the required 18+ eligibility confirmation, three compounding defects caused confusing errors and dead-end UI behavior:

1. **Missing dedicated error code (`src/domain/eligibility.ts`)**: Missing or incomplete Gemini eligibility declarations returned `PROVIDER_AGE_RESTRICTED` — the same code used when a declaration explicitly failed a minimum-age rule — rather than a distinct `GEMINI_ELIGIBILITY_REQUIRED` code.
2. **Error wrapping in `AIService` (`src/application/aiService.ts`) and `DirectBrowserAIProvider`**: Eight `catch (err)` blocks across `generateRawJson`, `streamText`, `streamCoachConversation`, and `generateCoachStructuredTurn` checked only `err instanceof AIError` and wrapped `EligibilityError` (and `ThirdPartyDisclosureRequiredError`) into generic `new AIError('AI_ERROR', ...)`. As a result, AI Coach surfaced `"AI Coach request failed — We couldn't complete this request. Your conversation is saved. Please try again."` with zero mention of the missing 18+ confirmation and no link to AI Setup.
3. **Unclear Test Connection UX & inconsistent eligibility sync (`AIProviderConnectPanel.tsx`, `AppContext.tsx`, `localEligibilitySync.ts`, server handlers)**:
   - Step 3 had no inline explanation or direct `"Review Eligibility Requirements"` action when eligibility was missing.
   - `AppContext` waited for a post-render `useEffect` to hydrate `aiDisclosureGate` on initial load and `refreshData()`, creating a brief stale-gate window.
   - Legacy `gemini` eligibility keys were handled inconsistently across `localEligibilitySync.ts`, Cloudflare Worker (`worker.ts`), `SessionCoordinatorDO`, `credentialVault.ts`, and Express (`server.ts`).

---

## 2. Affected User Journeys

1. **AI Coach (`/coach`) before completing Gemini 18+ eligibility**: Sending a prompt previously displayed a generic request failure with a useless retry button.
2. **AI Setup (`/ai-setup`) and Onboarding Stage B (`/onboarding`) Test Connection**: Users pasting a valid key saw `"Ready to test"` while Test Connection was blocked without an inline explanation or focus handoff to the 18+ eligibility card.
3. **Legacy / cross-tab eligibility state**: Profiles carrying a legacy `providerEligibility.gemini` key or loading fresh state could see mismatched eligibility decisions between UI, cross-tab storage mirror, and server/Worker handlers.

---

## 3. Error Classification Changes

- Added **`GEMINI_ELIGIBILITY_REQUIRED`** to `EligibilityErrorCode` (`src/domain/eligibility.ts`) and `AIErrorCode` (`src/domain/aiContracts.ts`), mapped to HTTP `403` in both `WorkerAIGateway` (`src/server/cloudflare/aiGateway.ts`) and `ServerAIProviderPipeline` (`src/server/ai/providerPipeline.ts`).
- Preserved strict separation across all error categories in `src/domain/aiErrorPresentation.ts` (zero technical leaks verified by `containsTechnicalErrorLeak`):
  - **Missing Gemini eligibility confirmation**: `GEMINI_ELIGIBILITY_REQUIRED` -> `"Gemini Eligibility Required"` / `"Gemini is unavailable because the required 18+ eligibility confirmation has not been completed. Open AI Setup to review the eligibility requirements."` (`isEligibilityError: true`, `isGeminiEligibilityRequired: true`, `isAuthError: false`, `retryable: false`).
  - **Explicit underage/rejected declaration**: `PROVIDER_AGE_RESTRICTED` (`isEligibilityError: true`, `isAuthError: false`, `retryable: false`).
  - **Third-party AI disclosure not accepted**: `ThirdPartyDisclosureRequiredError` -> `DISCLOSURE_REQUIRED` (`isDisclosureRequired: true`, `isEligibilityError: false`, `isAuthError: false`).
  - **Invalid API key**: `AUTH_ERROR` (`isAuthError: true`, `isEligibilityError: false`).
  - **Model unavailable**: `MODEL_UNAVAILABLE` (`isAuthError: false`, `isEligibilityError: false`).
  - **Network / provider unreachable**: `SERVICE_UNAVAILABLE` / `TIMEOUT` / `OFFLINE` (`isAuthError: false`, `isEligibilityError: false`).
- Updated `AIService` and `DirectBrowserAIProvider.normalizeDirectProviderError` to propagate `EligibilityError` and `ThirdPartyDisclosureRequiredError` untouched without recording fake server/routing failures.

---

## 4. Before / After User-Facing Behavior

| Journey | Before | After |
| :--- | :--- | :--- |
| **AI Coach (`/coach`) without 18+ confirmation** | Displayed generic `"AI Coach request failed — We couldn't complete this request"` with a Retry button and no link to AI Setup. | Immediately displays **`Gemini Eligibility Required`** with `"Gemini is unavailable because the required 18+ eligibility confirmation has not been completed. Open AI Setup to review the eligibility requirements."` and an **`Open AI Setup`** button linking directly to `/ai-setup#gemini-eligibility`. Zero Gemini API calls sent; composer never sticks in loading state. |
| **Settings (`/ai-setup`) Test Connection without 18+ confirmation** | Showed `"Ready to test"` on Step 2 with a blocked Step 3 and no inline eligibility explanation or direct review action. | Shows an inline **`Gemini Eligibility Required`** status block next to Step 3 with a **`Review Eligibility Requirements`** button. Clicking **Test Connection** remains active, shows the same clear explanation, focuses the 18+ checkbox, and sends **0** API requests. |
| **After completing 18+ confirmation** | Required finding a separate Save button; stale gate state possible on initial hydration. | Checking the 18+ box and clicking either **Save Gemini Eligibility** or **Test Connection** persists the user's explicit confirmation, updates UI immediately (`18+ confirmed`), removes the inline warning, and runs disclosure + Test Connection normally. |
| **Invalid API key / Network failure** | Could be confused with eligibility failures when generic messages appeared. | Invalid API keys display API-key-specific auth failure (`Connection Failed`); network failures display `AI Service Unreachable`, completely distinct from eligibility. |

---

## 5. Files Changed

- `src/domain/eligibility.ts` — Added `GEMINI_ELIGIBILITY_REQUIRED` error code, returned it for missing/invalid Gemini declarations, and added `resolveProviderEligibilityDeclaration(...)` for canonical + legacy `gemini` key normalization.
- `src/domain/aiContracts.ts` — Added `GEMINI_ELIGIBILITY_REQUIRED` to `AIErrorCode`.
- `src/domain/aiErrorPresentation.ts` — Added `GEMINI_ELIGIBILITY_REQUIRED` and `ThirdPartyDisclosureRequiredError` formatting plus explicit `isEligibilityError`, `isGeminiEligibilityRequired`, and `isDisclosureRequired` flags on `UserFacingAIError`.
- `src/application/aiDisclosureGate.ts` — Used `resolveProviderEligibilityDeclaration` for canonical and legacy Gemini declarations.
- `src/application/aiService.ts` — Propagated `EligibilityError` and `ThirdPartyDisclosureRequiredError` untouched across all 8 provider `catch` blocks while cleanly releasing active leases without counting server errors.
- `src/infrastructure/ai/directBrowserAIProvider.ts` — Rethrew `EligibilityError` and `ThirdPartyDisclosureRequiredError` untouched in `normalizeDirectProviderError`.
- `src/infrastructure/legal/localEligibilitySync.ts` — Normalized legacy `gemini` entries to canonical `gemini:google` during storage and BroadcastChannel mirror sanitization.
- `src/presentation/context/AppContext.tsx` — Synchronously hydrated `aiDisclosureGate` during startup initialization and `refreshData()`.
- `src/presentation/pages/AICoachPage.tsx` — Evaluated provider eligibility before disclosure/dispatch, rendered `Gemini Eligibility Required` title and clear message, omitted useless retry on non-retryable eligibility blocks, and linked **`Open AI Setup`** to `/ai-setup#gemini-eligibility`.
- `src/presentation/components/AIProviderConnectPanel.tsx` — Added `#gemini-eligibility` anchor and auto-focus on hash navigation, added inline `[data-testid="gemini-eligibility-inline-notice"]` with **`Review Eligibility Requirements`** button near Step 3, kept Test Connection clickable with focus handoff and 0 requests when unchecked, and aligned actionable tips so missing eligibility never suggests the API key is invalid.
- `src/server/cloudflare/worker.ts`, `src/server/cloudflare/sessionCoordinatorDO.ts`, `src/server/cloudflare/aiGateway.ts`, `src/server/ai/credentialVault.ts`, `src/server/ai/providerPipeline.ts`, `server.ts` — Mapped `GEMINI_ELIGIBILITY_REQUIRED` to HTTP `403` and used `resolveProviderEligibilityDeclaration` across all server/Worker eligibility checks.
- `src/domain/eligibility.test.ts`, `src/domain/aiErrorPresentation.test.ts`, `src/infrastructure/ai/geminiIntegrationRecovery.test.ts`, `e2e/scenario-gemini-recovery.mjs` — Added full unit, integration, and headless Chromium E2E regression coverage.

---

## 6. Automated & Browser E2E Verification Results

| Check | Command | Result | Status |
| :--- | :--- | :--- | :--- |
| TypeScript Check | `npm run typecheck` | 0 errors | **PASS** |
| Full Unit & Integration Suite | `npm test` | 564/564 passed (0 failed) | **PASS** |
| Worker Backend Suite | `npm run test:worker` | 131/131 passed (0 failed) | **PASS** |
| Architecture Guard | `npm run test:architecture` | 0 circular deps, 0 layer violations, 0 hardcoded models | **PASS** |
| Worker Bundle Check | `npm run worker:bundle:check` | Bundled cleanly (0 Node built-ins) | **PASS** |
| Production Build | `npm run build` | Built cleanly (`407ms`) | **PASS** |
| Gemini Eligibility & Integration Browser E2E | `node e2e/scenario-gemini-recovery.mjs` | 10/10 passed in headless Chromium `159.0.8154.6` | **PASS (Mocked Provider)** |

### Headless Chromium E2E Highlights (`e2e/scenario-gemini-recovery.mjs`)
- **Step 0 (`/coach` without eligibility)**: Displayed `Gemini Eligibility Required` + `"Gemini is unavailable because the required 18+ eligibility confirmation has not been completed. Open AI Setup to review the eligibility requirements."`, sent **0** Gemini API requests, kept composer unlocked, and navigated via **`Open AI Setup`** to `/ai-setup#gemini-eligibility`.
- **Step 1 (`/ai-setup` without eligibility)**: Displayed inline notice (`gemini-eligibility-inline-notice`) and **`Review Eligibility Requirements`** button; clicking **Test Connection** displayed `Gemini Eligibility Required`, focused the 18+ checkbox, and sent **0** Gemini API requests.
- **Steps 2–9**: Confirmed 18+ eligibility + Test Connection with `AQ.` key, invalid key auth error separation, `AIza` key update, Gemini 3.x thinking-part stripping, multi-line SSE, >6,000-char follow-up preservation, thread isolation, reload persistence, cancellation, error scoping, and Onboarding Stage B -> C unlock.

---

## 7. Security & Eligibility Boundaries Preserved

- The 18+ eligibility requirement remains strictly enforced and fail-closed on both client and server.
- No eligibility checkbox is ever auto-checked, no user age is inferred or fabricated, no additional PII is collected, and **0** Gemini API requests are ever sent before explicit user eligibility confirmation and disclosure consent.
- Ads remain disabled (`slots=0`).

---

## 8. Remaining Limitations

1. Live upstream Google Gemini API verification remains **BLOCKED** in this environment because `GEMINI_API_KEY` is unset; all browser E2E checks used deterministic Playwright network mocks at `https://generativelanguage.googleapis.com/**`.
2. Release status remains **NOT READY — DO NOT DEPLOY** until live provider verification and remaining release gates are completed.
