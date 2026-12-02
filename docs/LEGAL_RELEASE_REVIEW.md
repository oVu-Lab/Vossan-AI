# Legal Release Review

**Date:** 2026-12-02  
**Scope:** Final release gate review of `docs/legal/`, current implementation, and product flows.  
**Status:** NOT APPROVED FOR PUBLIC RELEASE — qualified legal review remains required.

## Documents reviewed

- `docs/legal/TERMS_OF_SERVICE_DRAFT.md`
- `docs/legal/PRIVACY_POLICY_DRAFT.md`
- `docs/legal/THIRD_PARTY_SERVICES.md`
- `docs/legal/DATA_RETENTION_AND_DELETION.md`
- `docs/legal/PRIVACY_CONTROLS_AND_RIGHTS.md`
- `docs/legal/COOKIE_AND_BROWSER_STORAGE.md`
- `docs/legal/INTERNATIONAL_DATA_TRANSFERS.md`
- `docs/legal/ELIGIBILITY_AND_PROVIDER_POLICY.md`
- `docs/legal/LEGAL_APPLICABILITY.md`
- `docs/legal/AI_DATA_FLOW.md`
- `docs/legal/README.md`
- `src/domain/legalConsent.ts`, `src/domain/eligibility.ts`, `src/domain/permissions.ts`, and relevant UI flows.

## Implementation facts verified

- Local-first workspace uses IndexedDB (`MeridianLocalDB`) and does not require an account for local use.
- No global age band, date of birth, country, region, guardian, or parent questionnaire was found in onboarding, account settings, AI setup, or checkout flows.
- Gemini eligibility remains provider-scoped: the user confirms Google's independent 18+ and regional requirements when choosing Gemini. Vossan does not verify Google account age.
- Custom OpenAI-compatible providers remain restricted unless the operator has verified their rules; declared-but-unverified providers fail closed.
- Premium checkout still requires a versioned age-of-majority self-declaration before Stripe Checkout; the server validates it and records it as self-declared, not legal proof of age.
- Third-party AI disclosure consent is versioned and provider/purpose scoped; missing, stale, or revoked consent blocks gated transmissions.
- Advertising is disabled in `APP_CONFIG.ads.enabled`; no live ad SDK requests were observed in the fresh Ads E2E run.
- Legal policy catalog version is `3.0.0`, material revision `3`, with publication status `pending_operator_approval` and `effectiveDate: null`. Re-acceptance logic triggers when the latest stored material revision is lower than the current one.
- Billing source includes signed webhook verification, idempotent webhook processing, server-verified entitlement snapshots, and checkout creation paths. Live billing was not exercised.

## Legal accuracy assessment

The drafts are generally accurate as **drafts**: they avoid fabricated operator identity, effective dates, legal approvals, certifications, and compliance claims. They also describe the current feature-level eligibility model and data flows with appropriate caveats.

The following wording remains internally inconsistent or potentially confusing and requires counsel/operator resolution before publication:

- Privacy Policy describes the Premium Plan as planned and not active, while Terms describe implemented Stripe paths and source/config includes billing routes. This should be reconciled to an approved launch posture.
- Terms still label paid subscriptions “future” while also describing Stripe Checkout behavior.
- Public product docs describe production default free Premium via `PREVIEW_PREMIUM_FREE_FOR_ALL=true` while advertising remains disabled. This is a business/legal positioning decision, not merely wording.
- Several drafts rely on unspecified retention periods and processor arrangements.

## Confirmation on additional user information

**No additional user information collection was introduced during this audit.** No age, DOB, country, region, guardian, parent, or new eligibility questionnaire was added. If counsel identifies a requirement that cannot be satisfied without such collection, it is recorded below as a blocker rather than implemented.

## Unresolved legal questions and release blockers

### P0 — Legal/publication blockers

- Legal entity name, registered address, governing law, venue, effective date, and official privacy/support contacts remain placeholders.
- Terms of Service and Privacy Policy require qualified legal review and approval before publication or public operation.
- No legal approval exists for GDPR/UK GDPR, CCPA/CPRA, COPPA, other state/national privacy regimes, ePrivacy, consumer-protection, advertising, or AI-transparency positions.
- No executed DPAs, SCCs, transfer impact assessments, adequacy assessments, or processor agreements are present.
- Children's cloud-account, community, and AI use is unresolved. No new global age gate was added. If counsel requires age assurance or verifiable parental consent, that requirement is a release blocker and must be implemented only under a separate approved design decision.
- Jurisdiction-specific minor thresholds and digital-consent duties are unresolved and are not inferred from IP.
- Payment subscription terms—price, billing period, renewal, cancellation, refund, taxes, chargebacks, consumer withdrawal rights, and entitlement timing—remain unresolved.
- Third-party provider terms, Gemini region list currency, custom-provider verification process, Cloudflare processing terms, Stripe terms, and Turnstile terms require review.

### P1 — Operational/legal prerequisites

- Confirm final launch posture for Free Premium, paid Premium, and advertising. Current source grants free Premium access by default while ads are disabled; this creates an unsupported business/legal model unless explicitly approved.
- Define and approve retention periods currently marked proposed.
- Establish rights-request operations and identity-verification workflow.
- Define support ownership and response process.
- Align public `/pricing`, `/about`, and legal drafts with the approved launch posture.
- Confirm provider/data-transfer notices match the actual deployed configuration.

## Potential release blockers summary

Public deployment should remain blocked until: operator identity fields are resolved; counsel approves the agreement set; minor-user and jurisdiction rules are resolved without unauthorized new collection; provider and payment terms are reviewed; contractual/operational requirements are in place; and the free-Premium/no-ads business posture is formally approved.

