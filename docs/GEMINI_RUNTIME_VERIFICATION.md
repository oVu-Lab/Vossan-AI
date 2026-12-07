# Vossan AI — Gemini Runtime Verification Report

- **Date**: 2026-12-02
- **Build Tested**: Fresh production `dist/` compiled via `npm run build` (`Vite 8.3.0`)
- **Browser Engine**: Headless Chromium `159.0.8154.6` via Playwright (`e2e/run-browser.mjs`)
- **Release Status**: **NOT READY — DO NOT DEPLOY**

---

## 1. Status Legend

- **PASS (Mocked Provider)** — Verified end-to-end in real compiled UI (`dist/`) running in headless Chromium with deterministic Playwright network interception at `https://generativelanguage.googleapis.com/**` (no live Google credentials sent).
- **PASS (Automated Unit/Worker)** — Verified directly against real production TypeScript modules with deterministic mock `fetch` / DO stubs.
- **BLOCKED (Real Provider)** — Cannot be executed in this environment because `GEMINI_API_KEY` is unset and no authorized test key was supplied. Mocked tests are never counted as live provider verification.

---

## 2. Independent 10-Workflow Verification Matrix (Before vs. After)

| # | User Workflow | Observed on `bf5f373` (Before) | Observed After Repair | Verification Method & Status |
| :--- | :--- | :--- | :--- | :--- |
| 1 | Entering or updating a Gemini API key (`AQ.` and `AIza`) | Contradictory `"Ready to test"` badge while Test Connection stayed disabled; stale async responses not guarded | Accurate badge text; accepts both `AQ.` and `AIza` keys; edits invalidate in-flight stale tests; invalid key never overwrites saved valid key | `e2e/scenario-gemini-recovery.mjs` checks 1–3, `geminiIntegrationRecovery.test.ts` — **PASS (Mocked Provider)** |
| 2 | Clicking Test Connection (eligibility + disclosure + retries) | Silently disabled dead button if 18+ checkbox wasn't saved via secondary button; HTTP 400 `thinkingConfig` aborted on model #1; skipped 4th enabled model; legacy `.gemini` key threw `PROVIDER_AGE_RESTRICTED` | Clicking early focuses 18+ check with clear alert (0 outbound calls); checking 18+ + clicking Test Connection saves declaration, opens disclosure modal (0 calls before consent), retries `thinkingConfig` 400 cleanly, tries all 4 enabled models, shows `Gemini Connected` + latency | `e2e/scenario-gemini-recovery.mjs` checks 1–2, 9; `geminiIntegrationRecovery.test.ts` — **PASS (Mocked Provider)** |
| 3 | Saving provider configuration & Onboarding Stage B -> C | Stale IndexedDB cooldowns persisted after key update; Stage C lacked disclosure listener outside `AppShell` | Verified key persists locally (`meridian.local.ai.config.v1`), clears stale Gemini health cooldowns in IndexedDB, unlocks `"Continue to Calibration"`, and Onboarding listens for `vossan:ai-disclosure-required` | `e2e/scenario-gemini-recovery.mjs` checks 2, 3, 9; `geminiIntegrationRecovery.test.ts` — **PASS (Mocked Provider)** |
| 4 | Opening AI Coach (`/coach`) | Rendered workspace cleanly; auth/eligibility errors lacked a link back to `/ai-setup` | Workspace loads cleanly; auth & eligibility error banners include direct `"Open AI Setup"` recovery button | `e2e/scenario-gemini-recovery.mjs` checks 4, 8 — **PASS (Mocked Provider)** |
| 5 | Sending first message (Decision 1 403 + Gemini 3.x thinking parts) | **FAIL**: `{ thought: true }` parts broke strict `CoachActionEnvelopeSchema` parsing on both stream and correction retry -> `"AI Coach request failed"` | Decision 1 `403` falls back cleanly; `part.thought === true` excluded in direct & Worker paths; multi-line SSE parsed cleanly; zero thought leakage into UI | `e2e/scenario-gemini-recovery.mjs` check 4; `geminiIntegrationRecovery.test.ts` — **PASS (Mocked Provider)** |
| 6 | Receiving first response | Failed on Gemini 3.x thought parts and multi-line SSE frames | Progressive reply renders, persists to IndexedDB, and composer returns cleanly from Stop to Send | `e2e/scenario-gemini-recovery.mjs` check 4 — **PASS (Mocked Provider)** |
| 7 | Sending follow-up message (>6,000 chars) | **FAIL**: Silently truncated at 6,000 chars (`sentLength: 6000`), chopping off newest user message and JSON footer (and rejected by Worker schema) | Prompts up to 36,000 chars preserved intact (tail-preserving cap); history + tail marker + JSON footer verified in outbound payload; Worker schema accepts `jsonMode: true` and 36k turns within 48k total cap | `e2e/scenario-gemini-recovery.mjs` check 5; `geminiIntegrationRecovery.test.ts` — **PASS (Mocked Provider)** |
| 8 | Receiving streamed responses & cancellation (`Stop`) | Multi-line SSE failed; Worker/Express proxy dropped `jsonMode` | Multi-line SSE, `jsonMode` forwarding across Direct/Worker/Express, and mid-stream **Stop** cancellation terminate cleanly and restore composer | `e2e/scenario-gemini-recovery.mjs` checks 4, 7; `geminiIntegrationRecovery.test.ts` — **PASS (Mocked Provider)** |
| 9 | Switching conversations, returning, and reload persistence | **FAIL**: Mid-flight error in Conv A leaked into Conv B; Regenerate kept old assistant turn at tail | Threads isolated cleanly; errors scoped to `convId`; both threads and messages survive full page reload | `e2e/scenario-gemini-recovery.mjs` checks 6, 8 — **PASS (Mocked Provider)** |
| 10 | Invalid keys, unavailable models, network failures, timeouts, server errors, CSRF & Turnstile | `MODEL_UNAVAILABLE`, `INVALID_RESPONSE`, `SERVICE_UNAVAILABLE`, and `QUOTA_EXHAUSTED` collapsed into generic copy | Distinct consumer-safe messages (`containsTechnicalErrorLeak === false`) for all error codes; safe retry without duplicate user message; zero Vossan CSRF headers sent to Google; strict Worker CSRF 33/33 intact; Turnstile 403 never retried as CSRF | `e2e/scenario-gemini-recovery.mjs` checks 3, 8; `e2e/scenario-csrf.mjs` (33/33); `geminiIntegrationRecovery.test.ts` (22/22) — **PASS (Mocked Provider & Automated)** |

---

## 3. Exact Browser E2E Verification Output

### 3.1 Gemini Browser E2E (`node e2e/scenario-gemini-recovery.mjs`)
- `[PASS] 1. /ai-setup explains 18+ eligibility when Test Connection is clicked early (0 outbound calls)`
- `[PASS] 2. Checking 18+ + clicking Test Connection saves eligibility, prompts disclosure, retries thinkingConfig 400, and connects with AQ. key`
- `[PASS] 3. Invalid key fails cleanly with classified error; updating to AIza key succeeds`
- `[PASS] 4. AI Coach first message strips thought parts, parses multi-line SSE, and renders reply`
- `[PASS] 5. Follow-up prompt (>6,000 chars) preserves history and tail without truncation`
- `[PASS] 6. Switching conversations isolates threads and page reload preserves persisted history`
- `[PASS] 7. Clicking Stop mid-stream cancels request cleanly and restores composer`
- `[PASS] 8. Errors stay scoped to failing conversation, auth errors link to /ai-setup, and retry recovers cleanly`
- `[PASS] 9. Onboarding Stage B verifies connection cleanly and unlocks Stage C Personal Calibration`
- **Summary**: **9/9 PASS** (Mocked Google Gemini boundary; 0 secrets logged or exposed; 0 Vossan CSRF headers attached to Google requests).

### 3.2 CSRF Browser E2E (`node e2e/scenario-csrf.mjs`)
- **Summary**: **33/33 PASS** (strict CSRF enforcement preserved across registration, login, session renewal, enforcement, session isolation, webhooks, and client token capture/replay).

---

## 4. Real-Provider Live Verification Status

- **Status**: **BLOCKED / NOT RUN**
- **Environment Evidence**: `GEMINI_API_KEY=UNSET`; no `.env` or `.env.local` file exists in `/Users/julian/Projects/Vossan-AI`.
- **Policy Compliance**: Zero live HTTP requests were sent to `https://generativelanguage.googleapis.com`. No API keys were requested in chat, hardcoded, printed, or screenshotted.
- **Required Manual Operator Verification Before Any Release Decision**:
  1. Supply a permitted non-production Google AI Studio test key (`AQ.` or `AIza`) locally in a secure shell environment variable (never commit it).
  2. Run the live server-side verification suite:
     ```bash
     MERIDIAN_RUN_REAL_AI_TESTS=1 GEMINI_API_KEY="$GEMINI_API_KEY" npm run test:real-ai
     ```
  3. Launch `npm run preview`, open `http://localhost:4173/ai-setup` in Chrome with DevTools Network open, confirm 18+ eligibility, paste the test key, click **Test Connection**, and verify:
     - Request hits `https://generativelanguage.googleapis.com/v1beta/models/<model>:generateContent` with `x-goog-api-key` header (no key in URL, no Vossan CSRF header, no CORS preflight error).
     - UI transitions from `Testing...` to `Gemini Connected`.
  4. Open `/coach`, send an initial message and a multi-turn follow-up, confirm streamed response renders cleanly without thinking prose or JSON syntax leaks, verify reload persistence, and verify clicking **Stop** aborts cleanly.
  5. Record whether direct browser CORS succeeded from the target browser environment; if a user's browser or upstream Google CORS policy blocks direct browser `x-goog-api-key` requests, note that Free mode intentionally fails closed without silent Worker proxying and requires evaluating an explicit server-proxy path if browser CORS is blocked upstream.
