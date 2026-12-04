# Vossan AI — Legal and Provider Review Package

**Date:** 2026-12-04 CST
**Status:** REVIEW REQUESTED — NOT LEGAL ADVICE, NOT A COMPLIANCE CLAIM
**Release status:** **NOT READY — DO NOT DEPLOY**

## Purpose and limits

This package assembles verified facts from the repository so a qualified professional can
review efficiently. It deliberately does **not** answer the legal questions — doing so
without counsel would be fabrication.

**Explicitly not contained in this package, and not to be inferred from it:**

- Any legal entity name, registered address, or contact identity beyond the one contact
  address already published in `docs/legal/README.md`.
- Any governing law, venue, or effective date.
- Any claim of legal approval, certification, or regulatory compliance.
- Any executed contract, DPA, or SCC.
- Any assertion that a provider's terms are accepted or that a provider has approved this
  use.
- Any confirmation that provider age or eligibility requirements have been met.

Where a fact could not be verified locally it is marked NOT VERIFIED.

## A. Verified facts

### A.1 Operator identity — missing

`docs/legal/TERMS_OF_SERVICE_DRAFT.md:5-6` and
`docs/legal/PRIVACY_POLICY_DRAFT.md:5-6` still contain `[LEGAL ENTITY NAME]`,
`[REGISTERED ADDRESS]`, `[GOVERNING LAW]`, and `[EFFECTIVE DATE]`. `docs/legal/README.md`
confirms these as unresolved, and records one confirmed contact address already in use for
general, support, and privacy correspondence.

**Question for owner:** what are the legal entity name, registered address, governing law,
venue, and effective dates? Counsel to confirm the resulting wording.
(P0-1, P0-2)

### A.2 Monetization conflict — unresolved

`PREVIEW_PREMIUM_FREE_FOR_ALL: "true"` appears at `wrangler.worker.jsonc:79,142,206` in all
three environments, granting Premium backend access to any authenticated account. Advertising
is disabled at `src/config/appConfig.ts:37`. Meanwhile:

- `docs/legal/PRIVACY_POLICY_DRAFT.md:15` describes the Premium Plan as a "planned future
  paid plan ... not implemented or active".
- `docs/legal/TERMS_OF_SERVICE_DRAFT.md:49` is titled "Paid subscriptions (future)".
- Source contains working Stripe checkout and webhook paths
  (`docs/legal/THIRD_PARTY_SERVICES.md:16` notes this, and marks live billing NOT VERIFIED).

Three inconsistent statements about the same product. Owner must choose a posture; counsel
must then align all three artifacts. **No configuration or code change has been made.**
(P1-6, P1-7, P1-8, P0-7)

### A.3 Age and eligibility model — provider-scoped only

Verified implementation facts:

- No global age band, date of birth, country, region, guardian, or parent questionnaire
  exists in onboarding, account settings, AI setup, or checkout.
- Gemini eligibility is provider-scoped: the user confirms Google's independent 18+ and
  regional requirements when choosing Gemini. Vossan does not verify Google account age
  (`src/domain/eligibility.ts`, `docs/legal/ELIGIBILITY_AND_PROVIDER_POLICY.md`).
- Custom OpenAI-compatible providers fail closed unless the operator has verified their
  rules; a declaration alone is insufficient.
- Premium checkout requires a versioned age-of-majority self-declaration, validated server
  side and recorded as self-declared — not legal proof of age.

**Question for counsel:** is the provider-scoped model defensible for each applicable
regime given no global age gate? If not, counsel must specify a remedy. **A new age gate
that collects additional user information requires explicit owner authorization and
separate legal review and is not authorized by this package.**
(P0-5, P0-6)

### A.4 Data processing and transfers — no executed agreements

`docs/legal/` contains no executed DPA or SCC for any processor. Subprocessors are
documented in `docs/legal/THIRD_PARTY_SERVICES.md`, with data categories and triggers per
processor:

- Cloudflare (Workers, D1, Durable Objects, R2, Turnstile) — configured in
  `wrangler.worker.jsonc`; deployment NOT VERIFIED.
- Google Gemini — prompt/messages, workspace context, images, model/settings, API key
  header.
- Custom OpenAI-compatible providers — same categories on a user-configured endpoint.
- Google Fonts — browser request metadata on every page load.
- Stripe — email, customer/subscription identifiers, checkout and payment status metadata;
  code paths implemented, live billing NOT VERIFIED.
- Google AdSense — **DISABLED**; no ad slots, no ad requests, publisher ID committed for
  build-time `ads.txt` verification only.

**Question for counsel and owner:** which of these require an executed DPA or SCCs, and do
existing provider terms already cover any of them? (P0-4, P0-8)

## B. Jurisdiction questions for counsel

No conclusion is offered here. Counsel should answer each in writing and reference the
answer from `docs/legal/LEGAL_APPLICABILITY.md`.

1. Which regimes apply, given the actual user population rather than an assumed one:
   GDPR, UK GDPR, CCPA/CPRA, COPPA, ePrivacy, consumer protection, AI transparency?
   (P0-3)
2. Under applicable law, is the provider-scoped 18+ confirmation model sufficient, or is a
   platform-level position on minors required? No new personal information collection is
   authorized. (P0-5)
3. Can jurisdiction rules be defined without inferring jurisdiction from IP address? What
   rules does counsel approve? (P0-6)
4. What ePrivacy / consent posture is valid for Google Fonts, Turnstile, third-party AI
   disclosure, and any future advertising — which is disabled and not authorized here?
   (P0-3)
5. What consumer-protection disclosures are required for price, renewal, refund, tax,
   chargeback, withdrawal rights, and entitlement timing? (P0-7)
6. What AI transparency disclosures are required for BYOK (bring-your-own-key) direct-to-provider use and for
   the optional server proxy? (P0-3)
7. Which retention periods must be approved rather than treated as engineering defaults?
   `docs/legal/DATA_RETENTION_AND_DELETION.md` marks a proposed 90-day lifecycle-audit
   window and a proposed 365-day deleted-account tombstone window. (P1-13)

## C. Required legal document changes

These identify *what must be reconciled*, not the replacement text.

| Document | Current problem | Required change | Blocker |
|---|---|---|---|
| `TERMS_OF_SERVICE_DRAFT.md` | Placeholder entity, address, law, dates | Replace with verified values | P0-1 |
| `TERMS_OF_SERVICE_DRAFT.md:49` | "Paid subscriptions (future)" conflicts with working billing code | Align with the owner's approved posture | P1-8 |
| `TERMS_OF_SERVICE_DRAFT.md` | Incomplete price, renewal, refund, tax, chargeback, withdrawal, entitlement timing | Draft complete terms for counsel approval | P0-7 |
| `PRIVACY_POLICY_DRAFT.md` | Placeholder entity, address, dates | Replace with verified values | P0-1 |
| `PRIVACY_POLICY_DRAFT.md:15` | "planned future paid plan ... not implemented or active" conflicts with source and Terms | Align with the owner's approved posture | P1-7 |
| `LEGAL_APPLICABILITY.md` | No counsel conclusion | Record written position per regime | P0-3 |
| `ELIGIBILITY_AND_PROVIDER_POLICY.md` | Provider-scoped model not legally approved | Record counsel position on minors | P0-5 |
| `DATA_RETENTION_AND_DELETION.md` | 90-day and 365-day windows marked proposed | Counsel-approved retention periods | P1-13 |
| Legal package as a whole | No qualified legal approval | Counsel sign-off with reviewer, date, scope | P0-2 |

**No unapproved "compliant" language may be added to these drafts.** Counsel must write or
approve the wording before publication.

## D. Provider confirmation questions

Send only the questions relevant to each provider. Do not claim an agreement, approval, or
acceptance that has not been received in writing.

### D.1 Cloudflare (Workers, Pages, D1, Durable Objects, R2, Turnstile)

- Which plan features are required for the configured bindings, and are they active on the
  account? (NOT VERIFIED)
- Is a DPA available, and does it cover account, session/device metadata, sync ciphertext,
  audit and receipt data? (P0-4)
- What are the current support terms for production Worker and D1 use? (P0-8)
- For Turnstile: confirm the production hostname `vossan-ai.pages.dev` is intended and
  properly registered, and confirm the key pairing, without exposing secret values.
  (P1-2)

### D.2 Stripe

- Confirm that live-mode capability, Checkout, Billing Portal, and webhook endpoints are
  configured as required for the approved posture. Review only — do not activate without
  owner authorization. (P1-22)
- Provide the applicable DPA and services agreement for review, including data retained by
  Stripe and any transfer mechanism. (P0-4, P0-8)
- Confirm the refund/dispute and chargeback workflow that the owner must staff. (P1-15)
- Confirm requirements for the owner's jurisdiction once P0-1 is answered. (P0-7)

### D.3 Google Gemini

- Confirm current 18+ and regional eligibility restrictions for the API and the applicable
  product terms. **Vossan must not bypass these restrictions or claim compliance on a
  user's behalf.**
- Confirm which data categories are processed for inference, retention/logging defaults,
  and whether an API-use DPA is available. (P0-4, P0-8)
- Confirm real API key validity, model availability, quota, and streaming behavior through
  the normal eligibility and disclosure gates. All current evidence is mock-based.
  (P1-23)

### D.4 Custom OpenAI-compatible providers

- The operator, not the end user, must verify each provider's age, regional, data-use, and
  API terms before the provider may be treated as verified. Unknown providers fail closed
  in source. (P0-8)
- Confirm processing terms and any transfer mechanism for each verified provider. (P0-4)
- Do not add a provider whose terms have not been reviewed.

### D.5 Google Fonts and AdSense

- Google Fonts: confirm current privacy/terms posture for font delivery. No activation
  decision is needed beyond documenting it.
- AdSense: **no action to enable.** Ads remain disabled. Any future activation needs an
  explicit owner decision, a legal/consent review, and provider approval. This package does
  not request it.

## E. Payment and subscription obligations still open

- Final monetization posture (P1-6).
- Price, billing interval, renewal, cancellation, refund, tax, chargeback, withdrawal
  rights, and entitlement timing (P0-7).
- Owner-approved refund and dispute authority and a recording standard (P1-15).
- Live checkout and webhook verification under authorization (P1-22).
- Legal-text alignment with the approved posture (P1-7, P1-8).

No pricing, entitlement, or billing change has been made by this package.

## F. Required agreements and approvals — status ledger

| Item | Status | Evidence |
|---|---|---|
| ToS / Privacy qualified legal approval | NOT OBTAINED | `docs/LEGAL_RELEASE_REVIEW.md` |
| Regime-specific legal positions | NOT OBTAINED | `docs/legal/LEGAL_APPLICABILITY.md`, `docs/OWNER_RELEASE_DECISIONS.md` |
| DPAs / SCCs | NO EXECUTED COPY | `docs/legal/` |
| Provider terms acceptance | NO RECORDED ACCEPTANCE | `docs/legal/THIRD_PARTY_SERVICES.md` |
| Retention period approval | PENDING | `docs/legal/DATA_RETENTION_AND_DELETION.md` |
| Real provider eligibility confirmation | VERIFIED IN SOURCE, NOT BY PROVIDER | `docs/legal/ELIGIBILITY_AND_PROVIDER_POLICY.md` |
| Live payment capability | NOT VERIFIED | `docs/legal/THIRD_PARTY_SERVICES.md:16` |

## G. Required evidence to close a review item

Counsel review is returned as dated written work product naming reviewer, scope, and
conclusion. Provider confirmation is returned on provider letterhead or via an official
account message and stored as a link or identifier, not copied into policy text. Owner
decisions are dated and signed or otherwise recorded.

**Review verdict remains:** NOT APPROVED FOR PUBLIC RELEASE. No item in this package is a
legal or compliance claim.
