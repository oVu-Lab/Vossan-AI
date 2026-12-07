# AI Coach Error Audit

**Date**: 2026-12-03  
**Objective**: Make every AI interaction predictable, recoverable, and understandable without modifying the verified Gemini eligibility implementation.

## 1. Audit Scope

Complete AI Coach request path:
- Provider selection and routing: `src/application/aiService.ts`, `src/application/localRoutingService.ts`, `src/domain/aiRouting.ts`
- Request construction and normalization: `src/infrastructure/ai/directBrowserAIProvider.ts`, `src/infrastructure/ai/httpGeminiProvider.ts`
- Eligibility and disclosure gates: `src/application/aiDisclosureGate.ts`, `src/domain/eligibility.ts`, `src/domain/permissions.ts`, `src/server/cloudflare/aiGateway.ts`, `src/server/ai/providerPipeline.ts`
- Structured response validation: `src/application/coachActionService.ts`, `src/domain/coachActionSchemas.ts`
- UI state and recovery: `src/presentation/pages/AICoachPage.tsx`
- User-facing copy: `src/domain/aiErrorPresentation.ts`

## 2. Error Classification Contract

### Canonical Codes

| Code | Meaning | Retryable | Recovery |
|---|---|---:|---|
| `AUTH_ERROR` | Invalid or expired provider credential | No | Open AI Setup and update key |
| `UNCONFIGURED` | No provider configured | No | Open AI Setup |
| `GEMINI_ELIGIBILITY_REQUIRED` | Missing 18+ confirmation | No | Open AI Setup at `#gemini-eligibility` |
| `PROVIDER_AGE_RESTRICTED` | Explicit underage declaration | No | Review provider requirements in AI Setup |
| `PROVIDER_REGION_RESTRICTED` | Provider unavailable in region | No | Use local mode or eligible custom provider |
| `PROVIDER_POLICY_UNKNOWN` | Missing custom provider terms declaration | No | Review provider policy in Settings |
| `PROVIDER_CLIENT_RESTRICTION` | Provider forbids client applications | No | Use local mode or compatible provider |
| `PROVIDER_REVIEW_REQUIRED` | Provider temporarily restricted | No | Try later or use compatible provider |
| `TURNSTILE_REQUIRED` | Human verification required | No | Complete verification |
| `RATE_LIMITED` | Temporary provider rate limit | Yes | Wait briefly and retry |
| `QUOTA_EXHAUSTED` | Daily quota reached | No | Wait for reset or switch key |
| `MODEL_UNAVAILABLE` | Model not available | No | Check model access in Settings |
| `CAPABILITY_UNSUPPORTED` | Requested capability unsupported | No | Change provider or request |
| `INVALID_ENDPOINT` | Invalid custom provider URL | No | Fix provider address |
| `SERVICE_UNAVAILABLE` | Network or provider unreachable | Yes | Check connection and retry |
| `TIMEOUT` | Request exceeded deadline | Yes | Retry; automatic model fallback is allowed |
| `CANCELLED` | User stopped generation or page unmounted | No automatic retry | Send again when ready |
| `EMPTY_RESPONSE` | Provider returned no usable text | Yes | Retry; user message preserved |
| `INVALID_RESPONSE` | Malformed or schema-invalid response | Yes | Retry; user message preserved |
| `PERSISTENCE_FAILED` | Local IndexedDB write failed | Yes | Retry; unsent message restored |
| `AI_ERROR` | Unclassified fallback | Conditional | Generic retry |

### Domain Invariants

- Eligibility errors are never `AUTH_ERROR` and never `AI_ERROR`.
- Disclosure requirements are never eligibility or auth errors.
- Invalid API keys are always `AUTH_ERROR` and never trigger fallback retries.
- `EMPTY_RESPONSE` is distinct from `INVALID_RESPONSE`.
- Conversation persistence failures are distinct from provider failures.
- User cancellation is always `CANCELLED`.
- `AI_ERROR` remains a last-resort catch-all and is not used for known failures.

## 3. Error Path Table

| Error condition | Root cause | Current behavior | Expected behavior | User-facing message | Recovery action |
|---|---|---|---|---|---|
| Missing Gemini eligibility | No 18+ declaration | Blocked before dispatch; specific eligibility copy; 0 requests | Unchanged | “Gemini Eligibility Required” | Open AI Setup |
| Explicit underage / region restriction / unknown policy | Provider eligibility evaluation | Blocked before dispatch with distinct copy | Unchanged | Specific provider-requirement message | Review provider requirements |
| Mandatory disclosure missing | No `coach_conversation` consent | JIT disclosure dialog before dispatch | Unchanged | “AI Data Disclosure Required” | Accept disclosure |
| Invalid API key | 401/403 or provider key error | `AUTH_ERROR`, no fallback, setup action | Unchanged | “AI Connection Needs Attention” | Open AI Setup |
| No provider configured | Provider config empty | `UNCONFIGURED` | Unchanged | “AI Connection Needs Attention” | Open AI Setup |
| Human verification required | Turnstile rejection | `TURNSTILE_REQUIRED` | Unchanged | “Verification Needed” | Complete verification |
| Temporary rate limit | HTTP 429 / `RESOURCE_EXHAUSTED` | `RATE_LIMITED`; bounded fallback | Unchanged | “AI Temporarily Busy” | Wait, then retry |
| Daily quota exhausted | Provider daily quota | `QUOTA_EXHAUSTED`; no fallback | Unchanged | “AI Daily Limit Reached” | Wait for reset or switch key |
| Model unavailable | HTTP 404 / model not found | `MODEL_UNAVAILABLE`; bounded fallback | Unchanged | “AI Model Unavailable” | Check Settings |
| Capability unsupported | No model with required capability | `CAPABILITY_UNSUPPORTED` | Unchanged | Provider capability message | Change provider or request |
| Invalid custom endpoint | URL validation fails | `INVALID_ENDPOINT` | Unchanged | “Check Provider Address” | Fix custom base URL |
| Network failure | Fetch/DNS/CORS error | `SERVICE_UNAVAILABLE`; bounded fallback | Unchanged | “AI Service Unreachable” | Check connection, retry |
| Timeout | First-token or total timeout | `TIMEOUT`; fallback to faster model where possible | Unchanged | “Request Timed Out” | Retry |
| User cancellation | Stop button or unmount | `CANCELLED`; no assistant write after abort | Unchanged | Toast: “Coach response cancelled” | Send again when ready |
| Streaming interruption | Aborted stream | `SERVICE_UNAVAILABLE` or `TIMEOUT`; partial text reset before fallback | Unchanged | Transient response message | Retry |
| Malformed structured output | JSON/Zod failure after correction retry | `INVALID_RESPONSE` | Unchanged classification; message no longer includes technical summary | “Unexpected AI Response” | Retry |
| Empty response | Provider returned empty text | Previously `INVALID_RESPONSE` | Now `EMPTY_RESPONSE` | “No AI Response” | Retry |
| Conversation persistence failure | IndexedDB write failed / conversation removed | Previously generic `AI_ERROR` and lost draft | Now `PERSISTENCE_FAILED`; unsent message restored; no assistant write | “Could Not Save Locally” | Retry |
| IndexedDB quota/transaction error reported as a rate limit | A raw `QuotaExceededError` reached the `/quota/` text heuristic before persistence handling | Previously `RATE_LIMITED` (“AI Temporarily Busy”) | Storage error names are now checked before the provider-text heuristic → `PERSISTENCE_FAILED` | “Could Not Save Locally” | Retry |
| Duplicate submission | Second send while turn active | `turnInFlightRef` blocks | Unchanged | No new error | Wait for current turn |
| Duplicate assistant message | Assistant ID already persisted | Raw `put()` overwrite | Pre-write duplicate check; no overwrite | “Could Not Save Locally” | Retry with fresh ID |
| Conversation switched during request | Active thread changes mid-request | Error scoped via `convId`; reply saved to original thread | Unchanged | Original conversation only | Review original thread |
| Thread switched while streaming | One turn in flight, user opens another thread | Previously showed “thinking” and a Stop control in the other thread | Header status, streaming bubble, phase indicator, and Stop control are scoped to the responding thread; other threads show a disabled Send | No misleading indicator in the other thread | Switch back to the responding thread to cancel |
| Conversation deleted during generation | User deletes active thread | Previously possible late write; correction retry could still fire | Abort + fresh existence check + pre-retry guard; no late coach request or orphan reply | No stale error after deletion | Start new conversation |
| Navigate away during generation | Component unmount or full document `pagehide` | Previously possible late React state updates and correction retry | `mountedRef`, unmount abort, `pagehide` abort, and pre-retry guard | No visible UI after navigation | No action needed |
| Reload after success | Page reload | Persisted assistant/user messages reload | Unchanged | No error | Continue conversation |
| Reload after failure | Page reload | Persisted user message reloads; no assistant reply | Unchanged | No stale error | Retry from composer |

## 4. Behavior Changes in This Repair

### `src/domain/aiContracts.ts`
- Added `EMPTY_RESPONSE` and `PERSISTENCE_FAILED` error codes.
- Added `persistence_failure` error category.

### `src/domain/aiRouting.ts`
- `EMPTY_RESPONSE` and `INVALID_RESPONSE` now participate in bounded fallback.
- `PERSISTENCE_FAILED` classified as `persistence_failure`.

### `src/domain/aiErrorPresentation.ts`
- `UserFacingAIError` now carries `messageSent` and `responseReceived`.
- Distinct titles/copy for `EMPTY_RESPONSE` and `PERSISTENCE_FAILED`.
- Storage error names (`QuotaExceededError`, `ConstraintError`, `InvalidStateError`,
  `TransactionInactiveError`, `DataError`, `ReadOnlyError`, `VersionError`) are classified
  as `PERSISTENCE_FAILED` before the provider rate-limit text heuristic runs, so a local
  IndexedDB failure is never shown as “AI Temporarily Busy”.
- Raw provider messages still never shown.
- Eligibility, disclosure, auth, quota, and network copy remains distinct.

### `src/application/coachActionService.ts`
- Empty second-stage response now emits `EMPTY_RESPONSE`.
- Malformed response copy no longer includes internal validation detail.

### `src/presentation/pages/AICoachPage.tsx`
- Error titles use the formatted category-specific title instead of a generic coach title.
- Error messages explicitly state whether the message was sent and whether a response was received.
- History is loaded from a fresh repository snapshot at turn start, preventing stale multi-turn state.
- Unsaved user drafts are restored when persistence fails before dispatch.
- An assistant-message write failure is wrapped in `PERSISTENCE_FAILED` rather than surfacing
  the raw storage exception to the provider-text heuristic.
- Assistant writes check that the target conversation still exists and that the assistant message ID is not already present.
- `mountedRef` prevents late state updates after unmount.
- A `pagehide` listener aborts in-flight coach turns on full document navigation.
- The correction retry checks `signal.aborted` before dispatch.
- Streaming status, phase indicator, and the Stop control are scoped to
  `respondingConvId === activeConvId`; unrelated threads show a disabled Send while a
  turn is in flight elsewhere.
- Starting or opening another conversation during an active turn keeps the in-flight
  reply scoped to its original conversation; the other thread shows a disabled Send
  instead of the Stop control.
- Deleting the active conversation aborts its in-flight turn and clears scoped UI state.

### Server compatibility
- `src/server/ai/providerPipeline.ts` and `src/server/cloudflare/aiGateway.ts` map new codes to HTTP statuses (`EMPTY_RESPONSE` → 502, `PERSISTENCE_FAILED` → 503).

## 5. Unresolved Limitations

- No live Gemini compatibility claim: all browser tests use deterministic synthetic provider mocks.
- Real Stripe, production deployment, production data, remote migrations, and live provider quota exhaustion were intentionally not exercised.
- IndexedDB quota exhaustion is covered by the existing storage reliability suite and the new `PERSISTENCE_FAILED` classification, but browser-level disk-full simulation is not deterministic without injecting storage failure hooks.
- Long-conversation performance is bounded by the Personal Context Engine’s token budget and Decision 1 history window; no unbounded history growth was introduced.
