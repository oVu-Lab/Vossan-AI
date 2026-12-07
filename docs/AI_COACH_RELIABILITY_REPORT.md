# AI Coach Reliability Report

**Date**: 2026-12-03  
**Status**: Local verification complete; live-provider verification intentionally not performed.

## 1. Summary

The AI Coach error pipeline now uses one domain-level `AIError` contract across application, presentation, infrastructure, and server layers. Known failures keep their specific classification and are not collapsed into `AI_ERROR`. Two new classifications close gaps found during the audit:

- `EMPTY_RESPONSE` — provider returned no usable text.
- `PERSISTENCE_FAILED` — local conversation write failed or the target conversation disappeared.

The UI now explains whether the user’s message was sent and whether a response was received, preserves unsent drafts when safe, prevents duplicate assistant writes, and avoids stale updates after navigation.

## 2. Root Causes and Fixes

| # | Root cause | Fix | Files |
|---:|---|---|---|
| 1 | Generic coach error title hid specific categories | Use `formatted.title` for all errors | `src/presentation/pages/AICoachPage.tsx` |
| 2 | User message cleared before successful persistence | Restore original draft on pre-dispatch failure | `src/presentation/pages/AICoachPage.tsx` |
| 3 | Error messages did not distinguish sent vs unsent | Added `messageSent` / `responseReceived` to presentation contract and error copy | `src/domain/aiErrorPresentation.ts`, `src/presentation/pages/AICoachPage.tsx` |
| 4 | Empty structured output was mislabeled as malformed JSON | Added `EMPTY_RESPONSE` | `src/domain/aiContracts.ts`, `src/application/coachActionService.ts` |
| 5 | Local write failures were not distinct from provider failures | Added `PERSISTENCE_FAILED` and status mapping | `src/domain/aiContracts.ts`, `src/domain/aiRouting.ts`, `src/server/ai/providerPipeline.ts`, `src/server/cloudflare/aiGateway.ts` |
| 6 | Stale snapshot could omit the latest user message | Load fresh repository snapshot at turn start | `src/presentation/pages/AICoachPage.tsx` |
| 7 | Late stream callbacks could update unmounted component | Added `mountedRef` guard and abort on unmount | `src/presentation/pages/AICoachPage.tsx` |
| 8 | Deleted conversation could receive a late assistant write | Abort active turn on delete and verify target exists before write | `src/presentation/pages/AICoachPage.tsx` |
| 9 | Duplicate assistant ID could overwrite existing message | Check for existing message before write | `src/presentation/pages/AICoachPage.tsx` |
| 10 | Raw IndexedDB `QuotaExceededError` matched the `/quota/` heuristic and was shown as “AI Temporarily Busy” | Wrap assistant writes in `PERSISTENCE_FAILED`; check storage error names before provider-text heuristics | `src/presentation/pages/AICoachPage.tsx`, `src/domain/aiErrorPresentation.ts` |
| 11 | Switching to another thread mid-request showed that thread as “thinking” and replaced its Send with a Stop button that cancelled the other thread | Scope the routing status and Stop control to `respondingConvId === activeConvId`; disable Send in other threads while a turn is in flight | `src/presentation/pages/AICoachPage.tsx` |

## 3. Conversation Integrity Results

| Scenario | Result |
|---|---|
| First message | User message persisted before provider dispatch; assistant persisted after successful validation |
| Multi-turn | Fresh snapshot at dispatch includes latest user turn |
| Long conversation | Existing Decision 1 window and context budget retained |
| Conversation switching | Reply and error remain scoped to originating conversation |
| Switch threads mid-request | Streaming bubble, phase indicator, header status, and Stop control remain scoped to the originating conversation; other threads show a disabled Send |
| Regenerate response | `skipUserPersist` reuses latest persisted user message; no duplicate user message |
| Retry failed response | User message is already persisted; retry uses same thread and does not create a second user message |
| Delete during generation | Turn aborted; no late coach request, recreated thread, or orphan assistant write |
| Navigate away during generation | `pagehide` abort + pre-retry cancellation guard; no stale UI, unhandled rejection, or orphan reply |
| Reload after successful response | Existing IndexedDB persistence path unchanged |
| Reload after failed response | Persisted user message remains; no assistant message is fabricated |

## 4. Performance and Reliability Review

- No unbounded retry loop: fallback remains limited by `AI_GOVERNANCE_CONFIG.queuePolicy.maxFallbackAttempts`.
- No automatic retry for auth, eligibility, disclosure, invalid input, invalid endpoint, or user cancellation.
- Streaming fallback continues to reset partial output via `onResetStream`, preventing concatenated partial responses.
- `turnInFlightRef` prevents duplicate concurrent submissions.
- `mountedRef` plus abort-on-unmount prevents abandoned stream callbacks from updating UI.
- Decision 1 caching and in-flight deduplication were not modified.
- No new event listeners are registered outside the existing React lifecycle.

## 5. Verification

See `docs/AI_COACH_ERROR_TEST_MATRIX.md` for exact commands and outcomes.

### Automated evidence
- `npm run typecheck` — PASS.
- `npm test` — PASS, 572 tests / 83 suites, 0 failures.
- `npm run test:worker` — PASS, 131 tests, 0 failures.
- `npm run test:architecture` — PASS, 0 circular dependencies, 0 layer violations.
- `npm run worker:bundle:check` — PASS.
- `npm run build` — PASS.
- Regression coverage for storage-error misclassification lives in
  `src/application/aiCoachReliability.test.ts` and `src/domain/aiErrorPresentation.test.ts`.

### Browser evidence
- `node e2e/scenario-gemini-recovery.mjs` — PASS 10/10 (unchanged eligibility/recovery flow).
- `node e2e/scenario-ai-coach-reliability.mjs` — PASS 13/13. Covers auth, empty, malformed,
  empty-stream, rate limit, quota, network, timeout, post-reply persistence failure,
  pre-dispatch persistence failure, multi-turn integrity, cancellation, cross-conversation
  scoping (including switching threads mid-request), retry without duplicate messages,
  reload, delete-during-generation, and navigate-away-during-generation. Evidence:
  `e2e/screenshots/ai-coach-reliability-evidence.json`.

## 6. Security and Privacy

- No API keys, credentials, stack traces, internal paths, request IDs, provider payloads, or raw HTTP errors are shown.
- No provider eligibility, disclosure, or entitlement rules were weakened.
- No additional personal information is collected.
- Ads remain disabled.
- No production access, deployment, remote migration, live Stripe, commit, push, merge, or staging operation was performed.

## 7. Limitations

- Browser provider behavior is simulated with Playwright network mocks. This is not real Gemini compatibility verification.
- Real provider rate-limit and quota behavior cannot be reproduced deterministically without live credentials.
- Live Gemini verification remains blocked by the absence of a configured `GEMINI_API_KEY`.
