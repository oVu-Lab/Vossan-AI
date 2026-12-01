# AI Disclosure Release Checklist

> Local-only engineering checklist. Legal review is still required before publication or public operation.

## Current version

- Third-party AI disclosure version: **`THIRD_PARTY_DISCLOSURE_VERSION = 1`** in `src/domain/permissions.ts`.
- Stored consent records must include `disclosureVersion`.
- Missing, outdated, or future-version records are invalid and block transmission.

## Version invalidation requirement

If the user-facing disclosure text or the categories of data sent to an AI provider materially change:

1. Update `getThirdPartyDisclosureCopy` and all translated/product copy.
2. Increment `THIRD_PARTY_DISCLOSURE_VERSION`.
3. Confirm old consent records no longer pass `hasValidDisclosureConsent`.
4. Confirm the UI shows the disclosure dialog again before the next gated request.
5. Update `docs/legal/AI_DATA_FLOW.md` and this checklist with the new version.

## Provider-specific behavior

- Consent is keyed by provider identity and purpose.
- Gemini consent does not authorize any custom provider.
- Custom-provider consent is scoped to the normalized custom host.
- Consent for one custom endpoint does not authorize a different custom endpoint.
- Tri-state advertising consent is separate from AI disclosure consent; enabling Premium Mode never grants ad consent.
- The server proxy applies independent CSRF/origin, Turnstile, rate-limit, provider-configuration, model-allowlist, SSRF, and schema-validation controls. It does not receive or duplicate browser-only disclosure consent records.

## Test coverage

- `src/infrastructure/ai/aiDisclosureRegression.test.ts` verifies:
  - missing, outdated, and current disclosure versions;
  - granted consent stores the current version;
  - revocation blocks future requests;
  - direct Gemini consent does not authorize custom endpoints;
  - consent for one custom endpoint does not authorize another;
  - `testConnection` and `fetchCustomModels` produce zero outbound requests without valid consent;
  - generation, streaming, classification, and decision evaluation block before network I/O;
  - HTTP proxy and direct-provider paths use the correct provider identity.
- `src/server/ai/aiGovernance.test.ts` verifies route-level CSRF, cookie isolation, secret redaction, model allowlist, and provider verification behavior.

## Remaining legal review

- Confirm proposed retention periods for AI disclosure records and account lifecycle/receipt records.
- Confirm GDPR/UK GDPR lawful basis, processor terms, and international transfer mechanism for each AI provider.
- Confirm CCPA/CPRA and other US state privacy applicability and notice requirements.
- Confirm COPPA/age-policy decision and intended audience.
- Confirm provider agreements, advertising disclosure, and consumer-protection obligations before enabling ads or payments.

