# AI Coach Lifecycle E2E Report

**Date:** 2026-12-03  
**Scope:** Deleting or navigating away from AI Coach during an in-flight generation.  
**Provider mode:** Deterministic mocked Gemini responses at the browser network boundary. No real Gemini compatibility is claimed.

## Intended lifecycle (observed in source)

- `AICoachPage` owns one `AbortController` per coach turn.
- React unmount cancels the active turn, and `mountedRef` suppresses late React state updates.
- Deleting the active conversation must abort that conversation's turn and reject late assistant writes if the conversation no longer exists.
- A document `pagehide`/`beforeunload` must cancel the active turn; the app container already uses `pagehide` for service cleanup.
- Cancellation must not retry, recreate deleted state, duplicate messages, or persist an orphan assistant reply.

## Defects found and repaired

1. **Correction retry after cancellation.** An aborted stream could fall through to the structured-output correction request because `runCoachTurn` did not re-check the signal before the retry.
   - Fix: re-check `params.signal.aborted` at the start of the coach turn and before the correction request in `src/application/coachActionService.ts`.
   - Regression: `src/application/coachStreaming.test.ts` test `3b` asserts only one generation request after abort.
2. **Full-page navigation did not cancel the active turn.** The React unmount effect does not run for a document navigation before the next page begins issuing requests.
   - Fix: add a `pagehide` listener in `src/presentation/pages/AICoachPage.tsx` that marks the component unmounted and aborts the active controller.
3. **E2E request counting was too broad.** The dashboard legitimately requests a daily affirmation after navigation. The scenario now counts only request bodies belonging to the coach turn under test, so unrelated AI calls cannot be misreported as duplicate coach requests.
4. **Confirmation dialog alert was misread as a coach error.** `ConfirmDialog` uses `role="alert"` for its description while closing. The scenario waits for the dialog to detach before asserting that no coach error banner remains.

## Deterministic browser assertions

`e2e/scenario-ai-coach-reliability.mjs` uses a `delayed` mock mode that holds the provider response for two seconds.

### Scenario 12 — Delete during generation
Verified:
- Generation starts and at least one coach provider request is dispatched.
- Deleting the conversation restores the idle UI; phase indicator, streaming bubble, and Stop control are gone.
- No coach error banner remains after the confirmation dialog closes.
- Waiting beyond the delayed response produces no additional coach provider request.
- IndexedDB contains no recreated conversation, no recreated thread messages, and no orphan assistant message.
- Unrelated conversation/message state is unchanged (zero conversations and messages in this clean session).
- Reloading shows no stuck loading state.

### Scenario 13 — Navigate away during generation
Verified:
- Generation starts and at least one coach provider request is dispatched.
- A full document navigation to `/` occurs while the request is pending.
- No additional coach provider request is issued after navigation (the dashboard affirmation call is explicitly excluded as unrelated).
- No coach phase indicator, streaming bubble, or Stop control appears outside AI Coach.
- No page error or unhandled promise rejection is recorded. The harness installs an `unhandledrejection` listener via an init script and persists it through navigation in `sessionStorage`.
- IndexedDB retains exactly one conversation and exactly one user message; no assistant reply is fabricated.
- Returning to `/coach` shows no stuck loading state and no duplicate assistant response.

## Exact result

`node e2e/scenario-ai-coach-reliability.mjs` — **PASS 13/13**.  
Evidence: `e2e/screenshots/ai-coach-reliability-evidence.json`.

These are mocked-provider browser tests. They do not verify real Gemini availability, key validity, quotas, or streaming behavior.
