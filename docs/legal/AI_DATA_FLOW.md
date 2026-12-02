# AI Data Flow & Disclosure

> **DRAFT — LEGAL REVIEW REQUIRED.**

## Paths

1. **Direct Gemini BYOK** — browser → `generativelanguage.googleapis.com`. API key in `x-goog-api-key`; prompt/messages/context/images in request body. Requires a Gemini-specific declaration confirming the user is 18+ and has reviewed Google’s regional terms; otherwise fails closed with `PROVIDER_AGE_RESTRICTED`. Vossan does not verify Google account age.
2. **Direct custom provider** — browser → user-configured HTTPS OpenAI-compatible endpoint. API key in `Authorization`; prompt/messages/images in body. Evaluated independently from Gemini. A local declaration alone is insufficient: unknown providers fail closed with `PROVIDER_POLICY_UNKNOWN`, and declared but unverified providers fail closed with `PROVIDER_REVIEW_REQUIRED` until an operator supplies a verified rule for that provider key. Provider CORS/terms apply.
3. **Explicit server proxy** — browser → Vossan AI `/api/ai/*` → provider. Implemented in source; current client default is direct. Enforces authoritative server-side provider eligibility checks (`POST /api/ai/eligibility`) before any upstream request or quota debit. API keys are server-memory/session encrypted, not browser-stored on this path.

## Context categories

Depending on feature and `aiPrivacy` toggles: display name, goals, habits, tasks, reflections, workouts, nutrition, planning notes, assessment/calibration content, uploaded images, and conversation history. Toggles limit categories but are not a PII scrubber.

## Eligibility & disclosure gates

Two independent gates execute immediately before provider network I/O:

1. **Provider Eligibility Gate (`evaluateCombinedEligibility`)** — Evaluates only the selected provider (`gemini` vs `custom`); there is no global platform eligibility layer. Rejects disallowed requests before any network call with structured error codes (`PROVIDER_AGE_RESTRICTED`, `PROVIDER_REGION_RESTRICTED`, `PROVIDER_POLICY_UNKNOWN`, `PROVIDER_CLIENT_RESTRICTION`, `PROVIDER_REVIEW_REQUIRED`). See [Eligibility & Provider Policy](./ELIGIBILITY_AND_PROVIDER_POLICY.md).
2. **Third-Party AI Disclosure Gate (`ThirdPartyAIDisclosureGate`)** — Consent is scoped to provider identity + purpose (`coach_conversation`, `image_analysis`, `audio_analysis`). Missing/invalid/revoked consent throws `THIRD_PARTY_AI_DISCLOSURE_REQUIRED` before the request. Microphone permission is not third-party consent.

The current disclosure version is **`THIRD_PARTY_DISCLOSURE_VERSION = 1`** (`src/domain/permissions.ts`). Every consent record stores `disclosureVersion`. Missing, outdated, or future-version records are rejected by `hasValidDisclosureConsent`, so a material disclosure-text change requires bumping the constant and renewed user consent before any gated transmission. Provider identity is derived from the selected provider and, for custom providers, the normalized custom host. Gemini consent does not authorize a custom endpoint, and consent for one custom host does not authorize another custom host.

Gated paths include direct and proxy generation, streaming, classification/decision evaluation, connection tests, and custom model discovery. The server proxy still applies independent CSRF, origin, Turnstile, rate-limit, eligibility, provider-configuration, model-allowlist, and input-schema controls; client disclosure consent is not duplicated into server-side consent records.

## Gemini Live / audio

`src/infrastructure/ai/geminiLiveClient.ts` is not present in the working tree, and it does not appear in the repository's all-object Git history (`git rev-list --all --objects`). No WebSocket, `wss://`, `bidiGenerateContent`, or equivalent real-time provider path was found in current source. A missing file alone is not treated as proof; the conclusion is based on current source search plus full Git object history. If a real-time path is added later, it must gate the first audio/text transmission with `audio_analysis` disclosure and must not treat microphone permission as consent.

## Browser speech recognition (alternate audio path)

The Social Practice screen uses the browser's `SpeechRecognition` / `webkitSpeechRecognition` API for voice dictation. The browser or operating system may process audio with its own speech-recognition service before returning a transcript; that audio processing is outside Vossan AI's control and is not a Gemini Live path. Vossan AI receives the transcript, and the resulting text is subject to the normal AI disclosure gate before it is sent to a provider. Microphone permission is not treated as AI-provider disclosure consent.

## User-facing limitations

AI outputs may be inaccurate; third-party providers process data under their own policies; users should not submit sensitive information they do not want processed externally.
