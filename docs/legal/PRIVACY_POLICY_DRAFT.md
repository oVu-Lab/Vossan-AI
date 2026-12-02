# Privacy Policy

> **DRAFT — LEGAL REVIEW REQUIRED.** This draft describes verified source behavior. It is not legal advice and must not be published until counsel completes review and all placeholders are resolved.

**Effective date:** `[EFFECTIVE DATE]`  
**Controller / provider:** `[LEGAL ENTITY NAME]`, `[REGISTERED ADDRESS]`  
**Privacy contact:** `vossan.contact@gmail.com`

## 1. Scope and product modes

Vossan AI is an independent AI-powered interface and local-first productivity workspace (not an AI model provider, and not affiliated with Google or Gemini) with the following plan structure:

1. **Free Plan (Local-First)** — available now; no account is required; personal workspace data is stored in browser IndexedDB (`MeridianLocalDB`).
2. **Optional Cloud Preview (source implementation)** — optional account, cloud sync, leaderboard, and community code paths exist in source; live advertising is disabled and paid billing is not active.
3. **Premium Plan (planned paid subscription)** — planned future paid plan for optional online services; pricing, billing intervals, and payment processing are not implemented or active.

## 2. Data that stays on your device

In Free Local-First mode, the following are stored in browser IndexedDB (`MeridianLocalDB`) unless you explicitly enable cloud features:

- profile and preferences (including local, provider-specific AI eligibility declarations such as a Gemini 18+ acknowledgment or a custom provider declaration; never a date of birth or global country/age declaration);
- habits, habit logs, goals, milestones, tasks, and calendar events;
- reflections, AI Coach conversations and messages;
- XP ledger, day sessions, achievements, challenges, and progress snapshots;
- workouts, meals, focus sessions, distractions, wellness entries, outfit entries, and breathing sessions;
- AI routing/quota metadata and local settings.

The app also uses browser `localStorage` for premium preferences, advertising consent state, UI sound preference, and BYOK AI configuration (including API keys in Free BYOK mode). A complete inventory is in [Cookies & Browser Storage](./COOKIE_AND_BROWSER_STORAGE.md).

## 3. Data that may leave your device

### 3.1 Direct browser-to-provider AI (default Free BYOK path)

When you configure an eligible third-party AI provider with your own API key, AI requests go directly from your browser to:

- a custom HTTPS OpenAI-compatible provider you configure after reviewing its official terms; or
- Google Gemini (`generativelanguage.googleapis.com`), only after you confirm Google’s independent 18+ and regional eligibility terms in a Gemini-specific declaration.

The request may include your message, conversation history, and enabled workspace context categories (for example goals, habits, tasks, reflections, workouts, nutrition, or planning notes). Context toggles limit categories but do not guarantee complete removal of personal information. Your API key is sent to the provider in an authentication header, not in the URL. Vossan AI does not receive these requests on this path.

Before the first transmission for a provider/purpose, the app requires explicit disclosure consent. Missing, invalid, or revoked consent blocks the request. Microphone permission alone is not treated as third-party data consent.

### 3.2 Optional server-side AI proxy

The source includes an explicit server-side AI proxy (`/api/ai/*`). When enabled by an operator or client configuration, prompts, messages, images, provider configuration, and related metadata transit Vossan AI’s Cloudflare Worker or Express server before being forwarded to the selected provider. On this path, the server maintains temporary per-session AES-256-GCM encrypted credential storage (`SessionCoordinatorDO` or server memory), a 10-minute idempotency cache, an essential HttpOnly cookie (`meridian_ai_sid`), and automatic 24-hour session expiration and cleanup. API keys on this path are not stored in browser storage, URLs, logs, or API responses.

The current client composition root selects direct browser-to-provider AI by default. Whether a particular deployment enables the proxy is **NOT VERIFIED** by this draft.

### 3.3 Account, authentication, sync, and community

If you enable Free Premium account features, the service may process:

- email address, display name, handle, public bio, password hash/salt, account status, and entitlement/subscription status. Cloud accounts do not require a global country/age declaration. Legacy `eligibility_json` columns may remain dormant for schema compatibility but are not populated by the current onboarding flow;
- session hashes, device identifiers, device labels/platform, user-agent, and truncated IP hashes;
- sync envelopes, ciphertext, nonces, entity identifiers, versions, sync epoch, timestamps, tombstones, and cursors;
- E2EE device public keys, wrapped key envelopes, key metadata, and recovery blobs;
- leaderboard XP records and community posts, comments, reports, and public profile metadata.

Sensitive sync entities (reflections and AI Coach history) require separate explicit opt-in and are stored as end-to-end encrypted envelopes. Structural sync metadata remains visible to the service.

### 3.4 Third-party browser requests

- **Google Fonts** (`fonts.googleapis.com`, `fonts.gstatic.com`) are loaded on page load and receive normal browser request metadata such as IP address and user-agent.
- **Cloudflare Turnstile** (`challenges.cloudflare.com`) is used for anti-bot verification on Premium authentication flows when enabled.
- **Cloudflare infrastructure** hosts static assets, Workers, Durable Objects, D1, and R2 when the cloud backend is deployed.
- An optional transactional email provider may receive email address and verification/recovery tokens when configured.

No analytics, behavioral tracking pixels, or live advertising SDKs are present in the current client source. Live AdSense is disabled.

## 4. Purposes

We process data to provide the local workspace, authenticate accounts, synchronize opted-in data, protect the service, operate leaderboard/community features, respond to user requests, maintain security/deletion audit evidence, and comply with applicable obligations. Advertising consent, if ever enabled, would be a separate purpose and separate choice.

## 5. Legal bases (conditional)

Where GDPR/UK GDPR applies, potential bases include performance of a contract, legitimate interests in security and service operation, consent for optional third-party AI disclosure and any future advertising, and legal obligation. This mapping requires professional legal review.

## 6. Retention

See [Data Retention & Deletion](./DATA_RETENTION_AND_DELETION.md). Local data persists until you delete it or clear browser storage. Cloud records persist while your account is active and are deleted through the account-deletion flow, subject to platform backup windows and documented audit retention.

## 7. Your controls and rights

See [Privacy Controls & User Rights](./PRIVACY_CONTROLS_AND_RIGHTS.md). Depending on your location, you may have rights to access, correct, delete, export, restrict, object, or withdraw consent. Requests can be sent to `vossan.contact@gmail.com`; identity verification may be required.

## 8. Feature-Level Eligibility and Independent AI Provider Terms

Vossan AI does not require a global country, region, or age-band declaration to use the local-first workspace. Eligibility information is requested only when a specific feature genuinely requires it. We do **not** collect full dates of birth and do **not** infer legal jurisdiction from IP geolocation.

Optional cloud accounts, cloud sync, backup, and account deletion do not impose a global age or region gate. They remain protected by authentication, session revocation, device registration, per-user isolation, and end-to-end encryption for sensitive sync data. Jurisdiction-specific obligations that may require additional safeguards remain under operator and counsel review; Vossan does not treat unknown legal requirements as permission or as a reason to collect a global declaration.

Third-party AI providers enforce their own terms and eligibility rules independently of Vossan AI. Google Gemini API requires API users to be 18 or older and is subject to Google’s regional restrictions; Vossan AI asks for a Gemini-specific confirmation when you connect to or use Gemini and does not verify Google account age. Custom OpenAI-compatible providers are governed by their own terms and remain restricted unless Vossan AI has verified the provider’s published rules. Vossan AI does not apply one provider’s age restriction to another provider or to the local workspace. See [Eligibility & Provider Policy](./ELIGIBILITY_AND_PROVIDER_POLICY.md) and [Legal Applicability](./LEGAL_APPLICABILITY.md).

## 9. International transfers

See [International Data Transfers](./INTERNATIONAL_DATA_TRANSFERS.md). Google, Cloudflare, and any configured AI/email providers may process data in other countries. Transfer mechanisms require legal review.

## 10. Changes and contact

Material changes will be reflected in an updated draft with a new effective date. Contact: `vossan.contact@gmail.com`.
