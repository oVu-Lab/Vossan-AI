# AI Coach Error Test Matrix

**Date**: 2026-12-03  
**Note**: All browser scenarios use deterministic mocks. They do **not** establish live Gemini compatibility.

## 1. Automated Unit / Integration Matrix

| Category | Test | Status |
|---|---|---|
| Auth error | Existing `aiService.test.ts`: no retry on `AUTH_ERROR` | PASS |
| Eligibility | `domain/eligibility.test.ts`: fail-closed Gemini eligibility | PASS |
| Disclosure | `infrastructure/ai/aiDisclosureRegression.test.ts` | PASS |
| Rate limit / quota | `aiService.test.ts`, `localRoutingService.test.ts` | PASS |
| Model unavailable | `aiService.test.ts`: 404 fallback behavior | PASS |
| Network / timeout | `coachTimeoutFallback.test.ts`: first-token and mid-stream timeout recovery | PASS |
| Cancellation | `coachStreaming.test.ts`, `coachTimeoutFallback.test.ts`: no further DB writes | PASS |
| Malformed response | `aiErrorPresentation.test.ts`, `aiService.test.ts` | PASS |
| Empty response | `aiCoachReliability.test.ts`, `aiErrorPresentation.test.ts` | PASS |
| Persistence failure | `aiCoachReliability.test.ts`, `storageReliability.test.ts` | PASS |
| Concurrent requests | Existing in-flight Decision 1 dedupe tests | PASS |
| Streaming interruption | `coachStreaming.test.ts`, `coachTimeoutFallback.test.ts` | PASS |
| Secret leakage | `aiErrorPresentation.test.ts`: no technical leaks | PASS |

## 2. New Deterministic Reliability Tests

`src/application/aiCoachReliability.test.ts` verifies:
- Every major error category retains a distinct user-facing title.
- `messageSent` and `responseReceived` survive formatting.
- Auth, eligibility, invalid input, and cancellation do not retry.
- Timeout, service unavailable, rate limit, model unavailable, empty response, and invalid response can use bounded fallback.
- Eligibility remains distinct from API key authentication.

`src/domain/aiErrorPresentation.test.ts` adds:
- `EMPTY_RESPONSE` title and safe copy.
- `PERSISTENCE_FAILED` title and safe copy.
- Raw storage error names (`QuotaExceededError`, `ConstraintError`, `InvalidStateError`,
  `TransactionInactiveError`, `DataError`, `ReadOnlyError`, `VersionError`) map to
  `PERSISTENCE_FAILED`, never `RATE_LIMITED`, even when the message contains “quota”.
- No technical leak in either message.

## 3. Browser Evidence Matrix

### Existing verified scenario
`e2e/scenario-gemini-recovery.mjs` (10/10 PASS, simulated Gemini provider):
- Eligibility block before any outbound request.
- Disclosure gate.
- Invalid key classified as auth error.
- Thinking-part stripping and multi-line SSE parsing.
- Long conversation history.
- Conversation switching and reload persistence.
- Cancellation.
- Scoped 503 error and safe retry.
- Auth error setup action.

### New reliability scenario
`e2e/scenario-ai-coach-reliability.mjs` — **13/13 PASS** (simulated provider, deterministic routes):
1. Auth error: distinct title, setup action, no retry control, exactly one request.
2. Empty response: blank reply after correction retry classified as `EMPTY_RESPONSE`.
3. Malformed response: strict-schema failure classified as `INVALID_RESPONSE`, raw payload not shown.
4. Empty stream body: distinct from a blank reply (`INVALID_RESPONSE`).
5. Rate limit: retryable `RATE_LIMITED`.
6. Quota exhausted: `QUOTA_EXHAUSTED`, no retry control.
7. Network failure: aborted request classified as `SERVICE_UNAVAILABLE`, retryable.
8. Timeout: unsettled stream classified as `TIMEOUT`, loading state cleared, retry offered.
9. Persistence failure after a reply: states a response was received and could not be saved; user message persisted once.
10. Persistence failure before dispatch: composer draft restored, nothing persisted, message states it was not sent.
11. Conversation integrity: first message, multi-turn single thread, cancellation, cross-thread error scoping, retry without duplicate user message, and reload after a successful retry.
12. Delete during generation: cancellation, no late request, no recreated thread, no orphan assistant message, no stuck loading state.
13. Navigate away during generation: pagehide cancellation, no stale UI, no unhandled rejection, no duplicate response, consistent IndexedDB state.

## 4. Conversation Integrity Matrix

| Scenario | Test source | Result |
|---|---|---|
| First message | Existing Gemini browser E2E + unit tests | PASS |
| Multi-turn | Existing Gemini browser E2E | PASS |
| Long conversation | Existing Gemini browser E2E (>6k char prompt) | PASS |
| Conversation switching | Existing Gemini browser E2E + new reliability E2E | PASS |
| Regenerate response | Unit tests (`skipUserPersist`) | PASS |
| Retry failed response | Existing Gemini browser E2E | PASS |
| Delete during generation | New reliability E2E scenario 12; IndexedDB and loading-state assertions after delayed response | PASS |
| Navigate away during generation | New reliability E2E scenario 13; pagehide cancellation, no stale UI, no unhandled rejection, no orphan reply | PASS |
| Reload after successful response | Existing Gemini browser E2E | PASS |
| Reload after failed response | Existing Gemini browser E2E + new reliability E2E | PASS |

## 5. Commands and Results

| Purpose | Command | Result |
|---|---|---|
| Typecheck | `npm run typecheck` | PASS |
| Full test suite | `npm test` | PASS (572 tests, 83 suites, 0 failures) |
| Worker suite | `npm run test:worker` | PASS (131 tests, 0 failures) |
| Architecture | `npm run test:architecture` | PASS |
| Worker bundle | `npm run worker:bundle:check` | PASS |
| Production build | `npm run build` | PASS |
| Existing Gemini browser E2E | `node e2e/scenario-gemini-recovery.mjs` | PASS 10/10 (mocked provider) |
| New reliability browser E2E | `node e2e/scenario-ai-coach-reliability.mjs` | PASS 13/13 (mocked provider) |

## 6. Simulation vs Real Provider

- **Simulated provider tests**: All Playwright routes intercept `https://generativelanguage.googleapis.com/**` and return controlled payloads. They verify UI classification, loading cleanup, recovery controls, message preservation, and request counts.
- **Real provider verification**: Not performed. No live Gemini key was used. Mocked tests must not be presented as proof of real Gemini compatibility, quota behavior, or production availability.
