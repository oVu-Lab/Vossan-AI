# Privacy Policy

> **DRAFT — LEGAL REVIEW REQUIRED.** This draft describes verified source behavior. It is not legal advice and must not be published until counsel completes review and all placeholders are resolved.

**Effective date:** `[EFFECTIVE DATE]`  
**Controller / provider:** `[LEGAL ENTITY NAME]`, `[REGISTERED ADDRESS]`  
**Privacy contact:** `[PRIVACY CONTACT EMAIL]`

## 1. Scope and product modes

Vossan AI is a local-first personal growth and planning application with three product modes:

1. **Free Local-First** — no account is required; personal workspace data is stored in the browser.
2. **Free Premium** — optional account, cloud sync, leaderboard, and community features; live advertising is currently disabled.
3. **Paid Premium (future)** — planned ad-free tier; payment processing is not implemented in the current source.

## 2. Data that stays on your device

In Free Local-First mode, the following are stored in browser IndexedDB (`MeridianLocalDB`) unless you explicitly enable cloud features:

- profile and preferences (including your versioned 18+ age-confirmation record: confirmed status, policy version, and acceptance timestamp);
- habits, habit logs, goals, milestones, tasks, and calendar events;
- reflections, AI Coach conversations and messages;
- XP ledger, day sessions, achievements, challenges, and progress snapshots;
- workouts, meals, focus sessions, distractions, wellness entries, outfit entries, and breathing sessions;
- AI routing/quota metadata and local settings.

The app also uses browser `localStorage` for premium preferences, advertising consent state, UI sound preference, and BYOK AI configuration (including API keys in Free BYOK mode). A complete inventory is in [Cookies & Browser Storage](./COOKIE_AND_BROWSER_STORAGE.md).

## 3. Data that may leave your device

### 3.1 Direct browser-to-provider AI (default Free BYOK path)

When you configure your own API key, AI requests go directly from your browser to:

- Google Gemini (`generativelanguage.googleapis.com`); or
- a custom HTTPS OpenAI-compatible provider you configure.

The request may include your message, conversation history, and enabled workspace context categories (for example goals, habits, tasks, reflections, workouts, nutrition, or planning notes). Context toggles limit categories but do not guarantee complete removal of personal information. Your API key is sent to the provider in an authentication header, not in the URL. Vossan AI does not receive these requests on this path.

Before the first transmission for a provider/purpose, the app requires explicit disclosure consent. Missing, invalid, or revoked consent blocks the request. Microphone permission alone is not treated as third-party data consent.

### 3.2 Optional server-side AI proxy

The source includes an explicit server-side AI proxy (`/api/ai/*`). When enabled by an operator or client configuration, prompts, messages, images, provider configuration, and related metadata transit Vossan AI’s Cloudflare Worker or Express server before being forwarded to the selected provider. API keys on this path are held in server memory or encrypted session storage and are not stored in browser storage, URLs, logs, or API responses.

The current client composition root selects direct browser-to-provider AI by default. Whether a particular deployment enables the proxy is **NOT VERIFIED** by this draft.

### 3.3 Account, authentication, sync, and community

If you enable Free Premium account features, the service may process:

- email address, display name, handle, public bio, password hash/salt, account status, versioned 18+ age-confirmation status (confirmed flag, policy version, and acceptance timestamp), and entitlement/subscription status;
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

See [Privacy Controls & User Rights](./PRIVACY_CONTROLS_AND_RIGHTS.md). Depending on your location, you may have rights to access, correct, delete, export, restrict, object, or withdraw consent. Requests can be sent to `[PRIVACY CONTACT EMAIL]`; identity verification may be required.

## 8. Minimum Age (18+ Only) and Children

Vossan AI is available only to users aged 18 or older. Individuals under 18 years of age are not permitted to access protected product functionality or create a Vossan AI account.

Before first use of protected features or account registration, you must explicitly confirm that you are at least 18 years old. We record the accepted policy version and acceptance timestamp, and we deny access by default whenever age confirmation is missing, unchecked, invalid, or outdated after a policy version update. We do not knowingly collect or process personal data from anyone under 18. If we learn that a user or account holder is under 18, access will be denied and associated cloud account data will be deleted. See [Legal Applicability](./LEGAL_APPLICABILITY.md) and the [Terms of Service](./TERMS_OF_SERVICE_DRAFT.md).

## 9. International transfers

See [International Data Transfers](./INTERNATIONAL_DATA_TRANSFERS.md). Google, Cloudflare, and any configured AI/email providers may process data in other countries. Transfer mechanisms require legal review.

## 10. Changes and contact

Material changes will be reflected in an updated draft with a new effective date. Contact: `[PRIVACY CONTACT EMAIL]`.
