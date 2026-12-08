# Privacy Policy

> **DRAFT — LEGAL REVIEW REQUIRED.** This draft describes verified source behavior. It is not legal advice and must not be published until counsel completes review and all placeholders are resolved.

**Effective date of this revision:** December 5, 2026  
**Controller / provider:** Individual operator (sole proprietor) operating under the product/website name **Vossan AI**, based in the **State of Texas, United States**.  
**Privacy contact:** `vossan.contact@gmail.com`  
**Review status:** DRAFT — updated for Texas sole-proprietor operation, 13+ non-personalized AdSense default, and $0.99/month Paid Premium; formal attorney review optional/pending before removing draft label.

## 1. Scope and product modes

Vossan AI is an independent AI-powered interface and local-first productivity workspace (not an AI model provider, and not affiliated with Google or Gemini) with the following plan structure:

1. **Free (Local-First Open-Source BYOK)** — free local-first workspace (`IndexedDB`) with user-supplied AI keys, zero server calls, and zero ads (Apache 2.0 open-source client).
2. **Free Premium (Ad-Supported)** — free hosted tier where users aged 13+ opt in to enable **non-personalized advertising (Google AdSense)** to unlock **Multi-Device Sync**, **Leaderboard**, and **Community** without paying.
3. **Paid Premium (Ad-Free, $0.99/month)** — optional monthly paid subscription removing advertising while providing full **Multi-Device Sync**, **Leaderboard**, and **Community** access.

**Preview-to-AdSense Transition:** During the AdSense review/preview period (`PREVIEW_PREMIUM_FREE_FOR_ALL=true`), Free Premium features are unlocked free with zero ads because `VITE_ADSENSE_SLOT_*` unit IDs are not yet published. Once Google AdSense approves the site and slot IDs are configured, users who have opted into Free Premium Mode will automatically be served **non-personalized ads** by default. Users may switch back to Free Local-First Mode (zero ads) or upgrade to Paid Premium ($0.99/month, ad-free) at any time.

- **Local-First mode** — available now; Apache 2.0 open-source BYOK; no account required; workspace data stored in browser IndexedDB (`MeridianLocalDB`).
- **Free Premium (Ad-Supported)** — opt-in account, sync, leaderboard, and community; defaults to non-personalized ads (`requestNonPersonalizedAds = 1`) once AdSense slots are active.
- **Paid Premium (Ad-Free)** — $0.99/month via Stripe Checkout; no advertising.

## 2. Data that stays on your device

In Free Local-First mode, the following are stored in browser IndexedDB (`MeridianLocalDB`) unless you explicitly enable cloud features:

- profile and preferences (including local, provider-specific AI eligibility declarations such as a Gemini 18+ acknowledgment or a custom provider declaration; no full date of birth is ever stored — cloud signup asks only for a neutral birth month and year to resolve an age band);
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

- email address, display name, handle, public bio, password hash/salt, account status, and entitlement/subscription status; an age band (`13_15` / `16_17` / `18_plus`, plus a temporary `turns_18_month` cleared at 18) resolved from the neutral birth month and year given at signup; a parent/guardian attestation timestamp for 13–17 accounts; and health-data-sync consent and leaderboard opt-in timestamps. Cloud accounts do not require a global country declaration. Legacy `eligibility_json` columns and the `age_confirmed_18_plus`, `age_policy_version`, and `age_confirmed_at_ms` columns added by `migrations/0006_age_requirement_and_consent.sql` remain dormant for schema compatibility and are **not written by any current code path**;
- session hashes, device identifiers, device labels/platform, user-agent, and truncated IP hashes;
- sync envelopes, ciphertext, nonces, entity identifiers, versions, sync epoch, timestamps, tombstones, and cursors;
- E2EE device public keys, wrapped key envelopes, key metadata, and recovery blobs;
- leaderboard XP records and community posts, comments, reports, and public profile metadata.

Sensitive sync entities (reflections and AI Coach history) require separate explicit opt-in and are stored as end-to-end encrypted envelopes. Structural sync metadata remains visible to the service.

**Age-band records are created at cloud signup.** Cloud signup resolves an age band (`13_15` / `16_17` / `18_plus`) from the neutral birth month and year given at signup and stores the band, a temporary `turns_18_month` (cleared at 18), and — for 13–17 accounts — a parent/guardian attestation timestamp. A separate age-related record is created at paid Premium checkout: a versioned age-of-majority **self-declaration** written to `account_lifecycle_events` as the event `premium_age_of_majority_declared`, containing a boolean confirmation, the policy version, the declaration timestamp, and the explicit markers `assuranceLevel: "self_declared"` and `isLegalProofOfAge: false` (`src/server/cloudflare/billingService.ts:229-248`). It stores no age, no date of birth, and no age range, and it is created only at checkout — not at signup, and not for local-first or free use. Because billing is env-gated and not verified live, this record is not created in ordinary current use.

**Leaderboard and community are user-generated-content features.** `/api/leaderboard` and `/api/community/*` expose a user's handle, display name, public bio, equipped badge, and XP, and support posts, comments, and reports (`src/server/cloudflare/premiumRoutes.ts`, `src/server/cloudflare/communityService.ts`). Where enabled, these features process and publicly display personal information and host content from other users, which is why the account, leaderboard, and community features are the specific features restricted to users 13 and over in section 1.1 of [Terms of Service](./TERMS_OF_SERVICE_DRAFT.md). Their deployed availability is **NOT VERIFIED**.

**Community safety screening.** Every Community post and comment passes a deterministic on-device-server safety check (Layer 1) that blocks links, personal/contact information, sexual content, self-harm and eating-disorder promotion, and — in the Teen space — body weight, measurements, and calorie numbers. Optional AI screening (Layer 2) runs ONLY when the operator configured an OpenAI-compatible Moderation API AND you consented (during Community Guidelines acceptance or in Profile > Account Standing; you can withdraw consent anytime). Layer 2 transmits ONLY the raw post/comment text to the moderation provider — no userId, email, handle, age band, IP address, or other metadata — and it is never Google Gemini. Flagged content is rejected; severe flags (sexual content involving minors, self-harm, violence) write an urgent non-identifying entry to the moderation audit log and are never hard-deleted by the screener. If the screening provider errors or times out, posting fails closed with an unavailable error when `MODERATION_AI_FAIL_CLOSED=true`, and otherwise falls back to Layer 1 with an audit warning.

### 3.4 Third-party browser requests

- **Google Fonts** (`fonts.googleapis.com`, `fonts.gstatic.com`) are loaded on page load and receive normal browser request metadata such as IP address and user-agent.
- **Cloudflare Turnstile** (`challenges.cloudflare.com`) is used for anti-bot verification on Premium authentication flows when enabled.
- **Cloudflare infrastructure** hosts static assets, Workers, Durable Objects, D1, and R2 when the cloud backend is deployed.
- An optional transactional email provider may receive email address and verification/recovery tokens when configured.

No analytics or third-party behavioral tracking pixels are present in the client source. Vossan AI does **not** use IP geolocation to infer your state of residence or to build a location profile. **One narrow exception:** the Cloudflare edge country (from the request's `cf.country`, with the `X-Vossan-Country` header only as a non-production fallback) is used solely to enforce US-first launch region gating for cloud accounts and Community — EEA, UK, Swiss, and Australian-teen access is fail-closed blocked at launch — and is not stored as your residence. Vossan AI does not collect state or country selection, residence, full dates of birth, or guardian identity beyond the parent/guardian attestation timestamp described in section 3.3, and does not run analytics to infer location.

### 3.1 Google AdSense Cookies & Personalized vs. Non-Personalized Ads

When you opt into **Free Premium (Ad-Supported)** and Google AdSense slots are active:

- **Default Non-Personalized Ads (13+ Posture):** Vossan AI configures Google AdSense to request **Non-Personalized Ads by default** (`adsbygoogle.requestNonPersonalizedAds = 1` in `src/presentation/components/AdSenseSlot.tsx`). Non-personalized ads are served using contextual information (such as page context or coarse location derived by Google) rather than past cross-site behavioral profiling.
- **AdSense Cookies & Local Identifiers:** Even for non-personalized ads, Google AdSense may set or read cookies or local browser identifiers for **frequency capping, aggregated ad reporting, and fraud/abuse prevention**. No AdSense script loads and no ad cookies are set in Free Local-First Mode or Paid Premium Mode.
- **Your Advertising Choices:**
  1. **Disable Ads via Local-First Mode:** Turn off Free Premium Mode in Settings/Profile at any time to return to Free Local-First BYOK mode with zero ad scripts or ad requests.
  2. **Upgrade to Ad-Free Paid Premium:** Subscribe to Paid Premium ($0.99/month) to retain hosted Sync, Leaderboard, and Community with zero ads.
  3. **Browser & Google Controls:** You may clear or block third-party cookies in your browser settings, or manage Google's ad preferences directly through Google's Ad Settings (`https://adssettings.google.com/`). Note that blocking ads while remaining in Free Premium Mode may restrict ad-funded Leaderboard/Community features while keeping your local data, export, deletion, and privacy controls accessible.

## 4. Purposes

We process data to provide the local workspace, authenticate accounts, synchronize opted-in data, protect the service, operate leaderboard/community features, respond to user requests, maintain security/deletion audit evidence, and comply with applicable obligations. Advertising consent, if ever enabled, would be a separate purpose and separate choice. Advertising is currently disabled; enabling it would require separate owner authorization and counsel review.

## 5. Legal bases (conditional)

Where GDPR/UK GDPR applies, potential bases include performance of a contract, legitimate interests in security and service operation, consent for optional third-party AI disclosure and any future advertising, and legal obligation. This mapping requires professional legal review.

## 6. Retention

See [Data Retention & Deletion](./DATA_RETENTION_AND_DELETION.md). Local data persists until you delete it or clear browser storage. Cloud records persist while your account is active and are deleted through the account-deletion flow, subject to platform backup windows and documented audit retention.

### 6.1 Cloud Data Inventory & Retention Schedule

| Data | Where it lives | Retention |
|---|---|---|
| Cloud account row (email, display name, handle, bio, password hash/salt, age band, `turns_18_month`, guardian attestation timestamp, health-data-sync consent, leaderboard opt-in) | D1 `users` | While your account is active; deleted through the account-deletion flow. |
| Age-of-majority self-declaration (checkout only) | D1 `account_lifecycle_events` (`premium_age_of_majority_declared`) | Retained as audit evidence for the account's lifetime; deleted with the account. |
| Sessions and devices | D1 sessions/devices tables | Revoked/deleted on sign-out, device removal, or account deletion. |
| Sync envelopes (E2EE ciphertext + structural metadata) | D1 sync tables | While your account is active; deleted with the account. Health-data sync records stop syncing when consent is withdrawn. |
| Leaderboard XP records | D1 leaderboard tables | While your account is active; hidden from the leaderboard when you opt out. |
| Community posts, comments, and reports | D1 `community_posts`, `community_comments`, `community_reports` | While your account is active; deleted with the account except posts/comments under a `legal_hold`, which stay soft-hidden with metadata scrubbed until the hold is released. |
| Moderation audit entries | D1 `moderation_audit_log` | Retained as non-identifying audit evidence (account ID hash only, never email) for safety and legal accountability; deleted only under a documented legal process. |
| Local workspace data | Browser IndexedDB (`MeridianLocalDB`) | Until you delete it or clear browser storage; never uploaded unless you enable cloud sync. |

Cloudflare platform backup windows may retain residual copies of deleted cloud records until platform recovery expires. The retention periods in `docs/PREMIUM_SYNC_ARCHITECTURE.md` and [Data Retention & Deletion](./DATA_RETENTION_AND_DELETION.md) are marked **proposed and requiring legal/business approval**; no retention period is legally approved and deployed purge execution remains unverified.

### 6.2 Law Enforcement & Data Requests

Vossan AI discloses personal information to law enforcement or other authorities only in response to valid legal process (such as a court order, warrant, or subpoena) or where disclosure is required by law — including mandatory reporting of apparent child sexual abuse material to the National Center for Missing & Exploited Children (NCMEC) under 18 U.S.C. § 2258A. Vossan AI does not voluntarily disclose the contents of end-to-end encrypted sync data, which it cannot decrypt. Where legally permitted, Vossan AI notifies the affected user of a request before disclosing. Requests should be sent to `vossan.contact@gmail.com` with the subject `[LEGAL REQUEST]`; Vossan AI may require verification of the requester's authority. No bulk or blanket disclosure is made.

## 7. Children, minors, and teen privacy rights

**Not child-directed; no knowing collection from children under 13.** Vossan AI is a general-audience productivity workspace and is not directed to children under 13. Vossan AI does not knowingly collect personal information from children under 13. Cloud signup asks for a neutral birth month and year before any account row is created; a birth month/year resolving to under 13 is rejected with no account created and no email stored, and 13–17 signups require an interactive parent/guardian attestation (a recorded confirmation, not verified proof of the guardian's identity or authority). The reasons the account, leaderboard, and community features are restricted to users 13 and over, and the limits of that restriction, are stated in section 1.1 of the [Terms of Service](./TERMS_OF_SERVICE_DRAFT.md). **This characterization is a factual description of product design, not a legal determination**: whether a service is directed to children turns on the multi-factor test in 16 C.F.R. § 312.2, and the operator has not measured its actual audience.

**A disclaimer is not an exemption.** COPPA duties attach to a service directed to children, or to an operator with **actual knowledge** that it has collected personal information from a child (15 U.S.C. § 6502(a)(1); 16 C.F.R. § 312.3). Actual knowledge can arise without any age field — for example from support correspondence, or from what a user writes in reflections or AI Coach messages. Vossan AI therefore does not claim that declining to collect age information places it outside COPPA, and does not claim that a contractual prohibition on under-13 use substitutes for verifiable parental consent under 16 C.F.R. § 312.5. That conflict is recorded as unresolved under P0-5 rather than treated as closed by this section.

**Parental and guardian rights where COPPA applies.** A parent or guardian may write to the privacy contact above to review the personal information collected from or about their child, direct that it no longer be collected or used, and request its deletion (16 C.F.R. §§ 312.5(c)(3), 312.6, 312.10). Vossan AI does not condition participation in any activity on a child disclosing more personal information than is reasonably necessary to participate (16 C.F.R. § 312.7). **Operational limit, stated plainly:** honoring such a request can require confirming the requester's identity and relationship to the child, while Vossan AI collects no guardian identity and operates no rights-request intake workflow verified in production (P1-11 and P1-13). This paragraph describes the right and the intended handling; it is not evidence that the handling is implemented, staffed, or deployed. A guardian's assumption of responsibility does not establish legal authority to act, and does not transfer any of Vossan AI's own obligations.

**Retention limitation.** Vossan AI retains a child's personal information no longer than reasonably necessary for the purpose for which it was collected, then deletes it using reasonable measures (16 C.F.R. § 312.10), subject to the platform backup limits in section 6. The retention periods in `docs/PREMIUM_SYNC_ARCHITECTURE.md` are marked **proposed and requiring legal/business approval**, so no retention period is legally approved and deployed purge execution remains unverified (P1-13).

**Third-party resources.** Loading third-party content such as Google Fonts causes the provider to receive browser request metadata including IP address, which falls within the persistent-identifier categories in 16 C.F.R. § 312.2, and an operator bears responsibility for collection performed by third parties on its service. A birth month/year age step now precedes account creation, but no age step precedes page load, so the mixed-audience design that permits collecting no personal information before age screening is **not available** to Vossan AI for pre-signup page loads in its current architecture. The conflict is recorded here rather than resolved by wording.

**Broader state definitions of "child."** Some state age-appropriate design regimes protect individuals **under 18** rather than under 13, and their trigger is that a service is *likely to be accessed by children*, which does not require Vossan AI to know any user's age. California's regime gives a covered business a choice between estimating a user's age and applying child protections to **all** consumers (Cal. Civ. Code § 1798.99.31(a)(5)); Vossan AI now collects a neutral birth month/year age band at cloud signup and applies age-appropriate protections per age tier (13–15, 16–17, 18+), with youth-protective advertising defaults applied to every user regardless of tier. Whether that satisfies any age-appropriate design statute is an intention for counsel to validate against each applicable statute, not a completed or approved implementation. Advertising-related teen duties, and Assembly Bill 2246 (Chapter 187, Statutes of 2026) effective January 1, 2027, are addressed in section 1.1 of the [Terms of Service](./TERMS_OF_SERVICE_DRAFT.md) and in `docs/legal/US_STATE_LAW_RESEARCH.md` section 1.2.

## 8. Your controls and rights

See [Privacy Controls & User Rights](./PRIVACY_CONTROLS_AND_RIGHTS.md). Depending on your location, you may have rights to access, correct, delete, export, restrict, object, or withdraw consent. Requests can be sent to `vossan.contact@gmail.com`; identity verification may be required.

## 9. Feature-Level Eligibility and Independent AI Provider Terms

Vossan AI does not require a global country, region, or age-band declaration to use the local-first workspace. Eligibility information is requested only when a specific feature genuinely requires it. We do **not** collect full dates of birth. Cloud signup asks for a neutral birth month and year to resolve an age band (`13_15` / `16_17` / `18_plus`); the Cloudflare edge country is used only for US-first launch region gating of cloud accounts and Community, and is not stored as your residence.

Optional cloud accounts, cloud sync, backup, and account deletion impose an age gate (minimum 13, or the higher minimum age of digital consent required in your jurisdiction; parent/guardian attestation required for 13–17) and a region gate (EEA, UK, and Swiss cloud access fail-closed blocked at launch; teen Community blocked in Australia and restricted regions). They remain protected by authentication, session revocation, device registration, per-user isolation, and end-to-end encryption for sensitive sync data. Jurisdiction-specific obligations that may require additional safeguards remain under operator and counsel review; Vossan does not treat unknown legal requirements as permission or as a reason to collect a global declaration.

Third-party AI providers enforce their own terms and eligibility rules independently of Vossan AI. Google Gemini API requires API users to be 18 or older and is subject to Google’s regional restrictions; Vossan AI asks for a Gemini-specific confirmation when you connect to or use Gemini and does not verify Google account age. Custom OpenAI-compatible providers are governed by their own terms and remain restricted unless Vossan AI has verified the provider’s published rules. Vossan AI does not apply one provider’s age restriction to another provider or to the local workspace. See [Eligibility & Provider Policy](./ELIGIBILITY_AND_PROVIDER_POLICY.md) and [Legal Applicability](./LEGAL_APPLICABILITY.md).

## 10. International transfers

See [International Data Transfers](./INTERNATIONAL_DATA_TRANSFERS.md). Google, Cloudflare, and any configured AI/email providers may process data in other countries. Transfer mechanisms require legal review.

## 11. Changes and contact

Material changes will be reflected in an updated draft with a new effective date. Contact: `vossan.contact@gmail.com`.
