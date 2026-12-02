# Vossan — Feature-Level Eligibility & AI Provider Policy

> **Internal Legal & Architecture Reference (`docs/legal/`)**
> **Last Reviewed:** `2026-12-02`
> **Policy Versions:** Provider Eligibility `v2` (`PROVIDER_ELIGIBILITY_POLICY_VERSION = 2`) · Premium Purchase `v1` (`PREMIUM_PURCHASE_POLICY_VERSION = 1`) · Legal Policy Catalog `v3.0.0` (material revision `3`)
> **Compliance Disclaimer:** This document describes Vossan’s technical eligibility architecture. It is **not legal advice** and does **not** establish global legal compliance. Jurisdiction-specific obligations and any provider rules not recorded in source remain subject to qualified legal counsel and operator review.

---

## 1. Policy Model

Vossan asks for eligibility information only when a specific feature genuinely requires it. Four concepts are kept separate:

| Layer | Applies to | What Vossan asks | Enforcement |
| :--- | :--- | :--- | :--- |
| **Platform eligibility** | Local workspace, optional cloud account, sync, backup, account deletion | **Nothing globally.** No country, region, age band, or date of birth is required to begin using Vossan. | No global eligibility gate. |
| **Third-party provider eligibility** | Connecting to or using an external AI provider | A provider-scoped declaration for the selected provider | Client disclosure/eligibility gate; authoritative server check on proxy routes. |
| **Premium purchase eligibility** | Initiating a Premium checkout | A checkout-time age-of-majority self-declaration | Client confirmation plus server-side validation before Stripe Checkout. |
| **Jurisdiction-specific legal requirements** | Operator obligations that vary by law | Not inferred from the user | Flagged for operator/counsel review; no IP-based inference. |

### 1.1 Removed global onboarding

The mandatory country/region selector and age-range selector were removed from onboarding, along with the blocking eligibility route gate, related UI components, state, and tests. Vossan does not replace them with another global eligibility questionnaire, does not collect date of birth, and does not infer legal jurisdiction from IP addresses.

The local-first workspace is available without an account or eligibility declaration. Optional cloud and Premium features remain independently protected by authentication, session, device, encryption, export, and deletion controls.

---

## 2. Platform Eligibility and Cloud Services

There is no global platform eligibility declaration. In particular:

- **Local workspace:** available without an account, country, region, or age declaration.
- **Cloud account creation and authentication:** requires valid credentials, session controls, and anti-abuse protections. It does **not** require a global country or age-band declaration.
- **Cloud sync and backup:** remain opt-in and retain authentication, device registration, per-user isolation, sync-version controls, and server-side authorization checks. Sensitive entities (reflections and AI conversation history) remain excluded by default and require separate opt-in plus client-side AES-256-GCM end-to-end encryption before upload.
- **Account deletion:** remains authenticated and continues to revoke sessions/devices, hard-delete application-level user data, and retain only the documented deletion receipt/tombstone behavior.
- **Community and leaderboard:** retain authentication, authorization, moderation, and rate-limit controls.

Removing the global declaration does **not** remove authentication, account isolation, encryption, CSRF/origin checks, rate limits, or deletion safeguards. Jurisdiction-specific obligations that may apply to cloud services are listed as unresolved items in Section 8 rather than being silently decided in code.

---

## 3. Independent AI Provider Eligibility

Source of truth: `PROVIDER_ELIGIBILITY_REGISTRY` and `evaluateProviderEligibility` in `src/domain/eligibility.ts`.

Provider eligibility is evaluated only when the user connects to or uses that provider. One provider’s age restriction is never applied to another provider or to the local workspace.

| Provider | Independent rule | Vossan behavior | Verification status |
| :--- | :--- | :--- | :--- |
| **Google Gemini API** (`gemini:google`) | API users must be 18+; regional restrictions apply; API Clients must not be directed toward or likely to be accessed by under-18s. Source: `https://ai.google.dev/gemini-api/terms`. | Requires an explicit Gemini-specific confirmation that the user is 18+ and has reviewed Google’s terms/regional restrictions. Without it, the request fails closed with `PROVIDER_AGE_RESTRICTED`. Vossan does not verify Google account age. | `verified` |
| **Custom OpenAI-compatible provider** (`custom:<host>`) | Governed solely by that provider’s own terms, minimum age, and regional rules. | A local declaration records the user’s review of the provider’s terms. A declaration alone is **not** sufficient: the provider remains restricted unless Vossan has a verified rule for that provider key. Unknown providers fail closed with `PROVIDER_POLICY_UNKNOWN`; declared but unverified providers fail closed with `PROVIDER_REVIEW_REQUIRED`. Verified rules use that provider’s own minimum age, not Gemini’s 18+ rule. | `unknown` until operator verification |

### 3.1 Provider declaration contract

`ProviderEligibilityDeclaration` is versioned (`policyVersion = 2`), bound to a provider key, stored locally, and mirrored across tabs only for provider declarations. It records:

- provider key, host, optional label, and optional official terms URL;
- whether the provider’s minimum age is known and what it is;
- whether the user’s region is restricted by that provider;
- the declaration timestamp and whether Vossan has verified the provider’s rules.

It does **not** record a global country, age band, date of birth, or API key.

### 3.2 Enforcement points

- Direct browser BYOK: the client eligibility/disclosure gate blocks an undeclared or ineligible provider before network I/O.
- Server proxy: `/api/ai/eligibility` accepts a provider-scoped declaration and the server re-evaluates it before any upstream request or quota debit.
- Gemini consent does not authorize a custom endpoint, and consent/eligibility for one custom host does not authorize another host.

Client-side enforcement cannot prevent a determined user from calling a third-party API outside Vossan with their own credentials. Server-hosted routes enforce eligibility authoritatively for their own paths.

---

## 4. Premium Purchase Eligibility

Source of truth: `evaluatePremiumPurchaseEligibility` in `src/domain/eligibility.ts` and the Premium checkout route in `src/server/cloudflare/premiumRoutes.ts` / `billingService.ts`.

- The age-of-majority declaration is requested **only when the user initiates a Premium purchase**.
- The declaration is versioned (`PREMIUM_PURCHASE_POLICY_VERSION = 1`) and records that the purchaser confirms reaching the age of majority applicable in their jurisdiction.
- The server validates the declaration before creating a Stripe Checkout session and records a PII-free lifecycle event with `assuranceLevel: 'self_declared'` and `isLegalProofOfAge: false`.
- The declaration is not proof of age, is not a substitute for Stripe’s own requirements, and does not use payment-card ownership as proof of adulthood.
- Stripe remains responsible for its own account, Checkout, payment, and any payment-related verification requirements.

---

## 5. Data-Minimization Invariants

- No date-of-birth collection.
- No IP-based jurisdiction inference.
- No global country/region or age-band onboarding gate.
- No treating a self-declaration as verified age assurance.
- No treating an unknown or unverified provider policy as permission.
- No applying Gemini’s 18+ rule to Vossan’s local workspace or to other providers.
- Legacy database eligibility columns may remain dormant for schema compatibility; no migration or production data change was made by this work.

---

## 6. Structured Error Codes

Provider denials use the following structured codes (HTTP `403` on server routes; typed `EligibilityError` on the client):

- `PROVIDER_AGE_RESTRICTED` — the provider-scoped declaration does not meet that provider’s minimum age.
- `PROVIDER_REGION_RESTRICTED` — the user declared that the selected provider is restricted in their region.
- `PROVIDER_POLICY_UNKNOWN` — the custom provider’s age/eligibility policy is unknown or undeclared.
- `PROVIDER_CLIENT_RESTRICTION` — a provider’s terms restrict API clients accessible to minors (reserved for operator-review cases).
- `PROVIDER_REVIEW_REQUIRED` — the custom provider has not been verified by Vossan.

Premium checkout uses `PREMIUM_AGE_DECLARATION_REQUIRED` when the age-of-majority declaration is missing or invalid.

---

## 7. What Was Retained

- Gemini’s independent 18+ and regional rules.
- Provider-specific consent/disclosure records and versioning.
- Premium checkout’s age-of-majority declaration and server validation.
- Stripe webhook signature verification, entitlement checks, and Checkout-side requirements.
- Account authentication, session revocation, device registration, per-user isolation, E2EE for sensitive sync data, export, and deletion controls.
- Fail-closed behavior for unknown or unverified provider eligibility.

---

## 8. Unresolved Legal & Operator Review Items

The following are intentionally not decided in code and require operator/counsel review:

1. **Children’s cloud-account policy (e.g., COPPA and analogous regimes).** With no global age declaration, Vossan does not currently establish a verified parental-consent workflow. Counsel should determine whether cloud accounts, sync, or external AI must be restricted for children in any jurisdiction, and whether an age-assurance or parental-consent mechanism is legally required.
2. **Jurisdiction-specific minimum-age duties.** EU/UK GDPR Article 8, UK/EEA youth-design rules, US state youth laws, and other regional regimes may impose obligations that vary by jurisdiction. These are not inferred from IP addresses and remain for counsel review.
3. **Custom provider verification process.** Custom providers currently fail closed unless an operator supplies verified rules in `verifiedProviderRules`. The operator needs a documented review, approval, and revocation process for each provider, including sanctions/regional restrictions.
4. **Stripe and payment-provider age requirements.** Counsel and the operator should confirm whether Stripe or applicable consumer/payment law requires age verification beyond the current self-declaration.
5. **Regional provider restrictions and sanctions.** Gemini’s restricted regions are recorded in source; counsel should verify that the list and enforcement approach remain current and appropriate.
6. **Operator identity, effective date, governing law, and dispute terms** for the public legal pages.
7. **Whether any jurisdiction requires a global eligibility notice or age gate** notwithstanding the feature-level model. If so, the requirement should be implemented narrowly and documented rather than reintroducing a universal questionnaire.
