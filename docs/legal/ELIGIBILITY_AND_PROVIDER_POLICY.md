# Vossan — Platform Age Eligibility & AI Provider Policy Architecture

> **Internal Legal & Architecture Reference (`docs/legal/`)**
> **Last Reviewed:** `2026-12-01`
> **Policy Versions:** Platform Eligibility `v2` (`PLATFORM_ELIGIBILITY_POLICY_VERSION = 2`) · Provider Eligibility `v2` (`PROVIDER_ELIGIBILITY_POLICY_VERSION = 2`) · Premium Purchase `v1` (`PREMIUM_PURCHASE_POLICY_VERSION = 1`) · Legal Policy Catalog `v2.0.0`
> **Compliance Disclaimer:** This document describes Vossan’s technical eligibility architecture and legal-source research. It is **not** legal advice and does **not** establish global legal compliance. Jurisdictions marked `requires_operator_review` or `unknown` and providers marked `requires_operator_review` remain restricted pending qualified legal counsel and operator sign-off.

---

## 1. Two-Layer Policy Separation

Vossan enforces three independent policy layers:

1. **Platform Eligibility Layer (`src/domain/eligibility.ts` — `evaluatePlatformEligibility`)**
   - Governs whether a user may access Vossan’s local-only workspace, optional Premium cloud account, cloud sync, community, leaderboards, or external AI routing based on their **self-declared jurisdiction** and **data-minimizing age eligibility band** (no date of birth is collected; legal jurisdiction is never silently inferred from IP geolocation).
   - Evaluates one of five canonical statuses across frontend and backend:
     - `eligible`
     - `guardian_consent_required`
     - `restricted`
     - `unknown`
     - `not_eligible`
   - Never treats an unverified checkbox as Verifiable Parental Consent (VPC).
   - Never silently interprets unknown jurisdictions as permission to process personal data.
   - Preserves lawful **local-only IndexedDB workspace** functionality on-device where actual data flows involve zero server account collection, zero cloud sync, zero advertising, and zero third-party AI transmission.

2. **Provider Eligibility Layer (`src/domain/eligibility.ts` — `evaluateProviderEligibility`)**
   - Evaluates third-party AI providers independently from platform eligibility.
   - A user being eligible for Vossan does **not** make them eligible for every AI provider.
   - One AI provider imposing an 18+ or API Client restriction does **not** impose a universal 18+ lock on unrelated Vossan features or independent custom providers.
   - A platform restriction can **never** be bypassed by switching AI providers (`evaluateCombinedEligibility` always evaluates platform eligibility first).

3. **Premium Purchase Declaration (`src/domain/eligibility.ts` — `evaluatePremiumPurchaseEligibility`)**
   - Checkout requires a versioned self-declaration that the purchaser has reached the age of majority applicable in their jurisdiction.
   - The declaration is not legal proof of age, does not replace verification required by Stripe or applicable law, and is not used to establish third-party AI-provider eligibility.
   - Any specific guardian, payment, or provider requirement is applied only when verified for that situation.

---

## 2. Platform Jurisdiction Applicability Matrix

Source of truth: `JURISDICTION_ELIGIBILITY_REGISTRY` in `src/domain/eligibility.ts`.

| Code | Jurisdiction | Min Age | Guardian Consent Below Threshold | VPC Workflow Available | Heightened Minor Safeguards (<18) | Verification Status | Official Legal Sources | Last Reviewed |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :--- | :--- |
| `US` | United States (Federal — COPPA) | 13 | Yes | **No** | No | `verified` | 15 U.S.C. §§ 6501–6506; 16 CFR Part 312 (FTC COPPA Rule) | `2026-12-01` |
| `US-CA` | United States — California | 13 | Yes | **No** | **Yes** (CCPA/CPRA 13–15 opt-in, minor safeguards) | `requires_operator_review` | Cal. Civ. Code § 1798.120(c) (CPPA); FTC COPPA Rule | `2026-12-01` |
| `GB` | United Kingdom | 13 | Yes | **No** | **Yes** (ICO Age Appropriate Design Code for <18 — cloud/AI restricted for 13–17 pending DPIA) | `verified` (statutory age 13; `<18` cloud restricted) | UK GDPR Art. 8; Data Protection Act 2018 s. 9; ICO Children’s Code | `2026-12-01` |
| `DE` | Germany (EU) | 16 | Yes | **No** | No | `verified` | Regulation (EU) 2016/679 (GDPR) Art. 8 | `2026-12-01` |
| `NL` | Netherlands (EU) | 16 | Yes | **No** | No | `verified` | EU GDPR Art. 8; UAVG Art. 5 | `2026-12-01` |
| `FR` | France (EU) | 15 | Yes | **No** | No | `verified` | EU GDPR Art. 8; Loi Informatique et Libertés Art. 45 (CNIL) | `2026-12-01` |
| `ES` | Spain (EU) | 14 | Yes | **No** | No | `verified` | EU GDPR Art. 8; Organic Law 3/2018 (LOPDGDD) Art. 7 | `2026-12-01` |
| `IT` | Italy (EU) | 14 | Yes | **No** | No | `verified` | EU GDPR Art. 8; D.Lgs. 196/2003 Art. 2-quinquies | `2026-12-01` |
| `SE` | Sweden (EU) | 13 | Yes | **No** | No | `verified` | EU GDPR Art. 8; Lag (2018:218) 2 kap. 4 § | `2026-12-01` |
| `KR` | South Korea | 14 | Yes | **No** | No | `verified` | Personal Information Protection Act (PIPA) Art. 22-2 (PIPC) | `2026-12-01` |
| `CA` | Canada | 13 | Yes | **No** | **Yes** (provincial variance e.g., Quebec Law 25 age 14) | `requires_operator_review` | OPC PIPEDA Meaningful Consent Guidelines | `2026-12-01` |
| `AU` | Australia | 15 | Yes | **No** | **Yes** (OAIC Children’s Online Privacy Code <18) | `requires_operator_review` | Privacy Act 1988 (Cth); OAIC APP Guidelines Ch. B | `2026-12-01` |
| `BR` | Brazil | 13 | Yes | **No** | **Yes** (LGPD Art. 14 children <12 & adolescents 12–17) | `requires_operator_review` | Law No. 13.709/2018 (LGPD) Art. 14 | `2026-12-01` |
| `OTHER` | Other / Jurisdiction Not Listed | `null` | Yes | **No** | **Yes** | `unknown` | Unmapped — fail closed for cloud/sync/community/AI | `2026-12-01` |

### Feature Access Semantics by Platform Outcome
- **`eligible` (Adult 18+ in mapped jurisdiction, or eligible minor `>= minimumAge` in `verified` jurisdictions without heightened `<18` cloud holds):** Local workspace, optional cloud accounts/sync/community, and independent AI provider eligibility evaluation are available.
- **`guardian_consent_required` (Below statutory `minimumAge`, no VPC workflow):** Cloud accounts, cloud sync, community, leaderboards, and external AI calls are blocked with `GUARDIAN_CONSENT_REQUIRED`. Purely local browser workspace (`local_workspace`) stays available with zero server data collection.
- **`restricted` (Minors `<18` in `requires_operator_review` heightened-safeguard jurisdictions such as `GB`, `US-CA`, `CA`, `AU`, `BR`):** Cloud accounts, sync, community, leaderboards, and server-hosted AI are blocked with `PLATFORM_NOT_ELIGIBLE` until jurisdiction-specific youth safeguards and counsel sign-off are completed. Adults (`18+`) in these jurisdictions remain eligible for platform features.
- **`unknown` (`OTHER` / unmapped jurisdiction):** Cloud accounts, sync, community, leaderboards, and external AI are blocked fail-closed with `PLATFORM_NOT_ELIGIBLE`. Local-only browser workspace remains available.

---

## 3. Independent AI Provider Eligibility Matrix

Source of truth: `PROVIDER_ELIGIBILITY_REGISTRY` in `src/domain/eligibility.ts`.

| Provider ID | Minimum Age | Supported / Restricted Regions | Adult Account Required | Client Application Restrictions | Eligibility Status | Default Runtime Behavior | Official Terms URL |
| :--- | :---: | :--- | :---: | :--- | :---: | :--- | :--- |
| `gemini` | 18 | Global with sanctions exclusions (`CU`, `IR`, `KP`, `SY`) | Yes | Prohibits API Clients directed toward or likely to be accessed by individuals under 18 | `requires_operator_review` | **Blocked by default** across both BYOK and server proxy (`PROVIDER_CLIENT_RESTRICTION` / `PROVIDER_REVIEW_REQUIRED`, or `PROVIDER_AGE_RESTRICTED` / `PROVIDER_REGION_RESTRICTED`) | `https://ai.google.dev/gemini-api/terms` |
| `custom` | User-declared (`null` by default) | User-declared | User-declared | Does **not** inherit Gemini’s 18+ or API Client restrictions | `unknown` | Fails closed (`PROVIDER_POLICY_UNKNOWN`) until the user reviews official provider terms and submits a local declaration (`verifiedByVossan: false`). Evaluated against declared min age (`PROVIDER_AGE_RESTRICTED`) and region (`PROVIDER_REGION_RESTRICTED`). | Provider-specific (user-entered optional URL) |

---

## 4. Google Gemini API Contractual Compatibility Assessment

Google Gemini cannot be treated as a simple `minimumAge: 18` toggle because the **Google Gemini API Additional Terms of Service** (`https://ai.google.dev/gemini-api/terms`) impose both **API User** and **API Client** constraints:

1. **18+ API User vs. Mixed-Age Platform:**
   - The Gemini API Additional Terms require API users to be at least 18 years old and position the Gemini API primarily for developer/business use. Allowing Vossan itself to serve eligible under-18 users does not satisfy Google’s 18+ API user rule, and Vossan does **not** verify Google account age or satisfy Google AI Studio’s age requirements.
2. **Prohibition on API Clients Directed Toward or Likely to Be Accessed by Under-18s:**
   - The Gemini API Additional Terms restrict using the Gemini API in an "API Client" directed toward or likely to be accessed by individuals under the age of 18. Because Vossan’s redesigned platform permits eligible minors in verified jurisdictions (and local-only workspace access), integrating Google Gemini directly into the same general-audience client raises an API Client terms conflict even if Vossan attempts to gate the Gemini button to users self-declaring `18+`.
3. **Why BYOK Does Not Automatically Exempt Vossan:**
   - Bring-Your-Own-Key (BYOK) direct browser calls still route requests from Vossan’s client UI, prompt templates, and application code to Google’s Gemini API endpoints. A client application sending structured requests to the Gemini API may still be characterized as an "API Client" under Google’s terms. Accordingly, Vossan blocks Gemini by default across **both** Direct Browser BYOK (`ai_byok_gemini`) and Server Proxy (`ai_server_proxy`) paths.
4. **Google AI Studio Onboarding Impact:**
   - Google AI Studio enforces Google’s own 18+ developer onboarding rules for generating Gemini API keys. Vossan does not encourage, guide, or claim to qualify under-18 users to obtain a Google AI Studio key, and Vossan does **not** verify Google account age or claim to satisfy Google’s onboarding checks.
5. **Google Cloud / Vertex AI vs. Google AI Studio / Gemini API:**
   - Enterprise Google Cloud / Vertex AI deployments operate under the Google Cloud Terms of Service and Service Specific Terms rather than the consumer/developer Google AI Studio Gemini API Additional Terms. Migrating server-hosted Gemini capabilities to Google Cloud / Vertex AI under an operator-executed Cloud agreement (with DPA/SCCs and appropriate age/safety governance) is a distinct contractual path from AI Studio BYOK and requires separate legal review and architecture work.
6. **Google Workspace / Workspace for Education vs. Gemini API:**
   - Google Workspace and Google Workspace for Education have separate domain-administrator contractual frameworks for youth/educational use. Those agreements do **not** apply to consumer/developer Gemini API keys issued via Google AI Studio.
7. **Required Operator & Legal Counsel Actions Before Enabling Gemini:**
   - Obtain written legal review (and, where appropriate, written clarification or commercial agreement with Google) confirming whether any of the following options is contractually compliant:
     - (a) Operating a separate adult-only API client deployment isolated from mixed-age Vossan;
     - (b) Migrating server-side Gemini access to Google Cloud / Vertex AI under executed enterprise terms; or
     - (c) Maintaining Gemini disabled and directing users to compliant custom OpenAI-compatible providers.
   - Until documented sign-off is completed, `OPERATOR_APPROVED_PROVIDERS` must remain unset in production environments so Gemini stays fail-closed.

---

## 5. Guardian Consent & Technical Enforcement Limitations

- **No Verifiable Parental Consent (VPC) Workflow Implemented:**
  - Vossan currently has **zero** verified guardian-consent workflow (`verifiedGuardianConsentWorkflowAvailable: false`, `verifiedGuardianConsent: false`).
  - A simple checkbox or self-attestation is **never** treated as verified parental consent.
  - Whenever a user’s declared age band falls below the statutory threshold for their declared jurisdiction, cloud accounts, cloud sync, community, leaderboards, and external AI calls are blocked with `GUARDIAN_CONSENT_REQUIRED`.
- **Self-Declaration vs. Age Assurance:**
  - All declarations are explicitly tagged `assuranceLevel: 'self_declared'` and `jurisdictionSource: 'user_declared'`. Vossan does not collect full dates of birth and does not perform identity/document verification.
- **Premium Purchases:**
  - Vossan requires a separate age-of-majority self-declaration at checkout and records its policy version and timestamp in the account lifecycle event log. The server rejects missing or invalid declarations. Stripe remains responsible for its own account, Checkout, and payment requirements.
  - A payment card is not treated as proof of adulthood. Vossan does not implement a guardian identity-verification or document-collection workflow.
- **Client-Side BYOK Enforcement Limitation:**
  - In Free Local-First BYOK mode, browser-side policy checks (`ThirdPartyAIDisclosureGate`, `DirectBrowserAIProvider`) prevent Vossan’s UI and code from transmitting requests to blocked or undeclared providers, but client-side enforcement cannot prevent a determined user from opening DevTools or calling an external provider directly outside Vossan with their own API key.
  - All server-hosted routes (`/api/ai/*`, `/api/auth/*`, `/api/sync/*`, `/api/community/*`, `/api/leaderboard/*`) enforce eligibility authoritatively on the server before any upstream provider fetch, quota charge, or cloud account creation.

---

## 6. Structured Error Codes (Frontend & Backend Contract)

All eligibility denials use the exact structured error codes below (HTTP `403` on server routes; typed `EligibilityError` / `AIErrorCode` on client):

- `PLATFORM_ELIGIBILITY_REQUIRED` — Missing, invalid, or outdated platform eligibility declaration (including legacy v1 18+ records lacking declared jurisdiction).
- `PLATFORM_NOT_ELIGIBLE` — Declared jurisdiction is `unknown` or subject to heightened minor safeguards restricting the requested feature.
- `GUARDIAN_CONSENT_REQUIRED` — User is below the declared jurisdiction’s statutory minimum age and no verified guardian-consent workflow is available.
- `PROVIDER_AGE_RESTRICTED` — User’s declared age band is below the selected AI provider’s minimum age requirement.
- `PROVIDER_REGION_RESTRICTED` — User’s declared country/region is restricted by the selected AI provider.
- `PROVIDER_POLICY_UNKNOWN` — Custom provider eligibility declaration is missing, outdated, or marks provider age rules as unknown.
- `PROVIDER_CLIENT_RESTRICTION` — Provider terms restrict API clients accessible to minors (e.g., Google Gemini API Additional Terms).
- `PROVIDER_REVIEW_REQUIRED` — Provider integration requires operator/legal compatibility review before activation.

---

## 7. Unresolved Operator & Counsel Review Items

The following items remain intentionally open (no fabricated entity names, contact details, governing law, effective dates, or approvals):

1. Legal operator entity name and registered business/mailing address (general, support, and privacy contact email is confirmed as `vossan.contact@gmail.com`).
2. Governing law and dispute resolution venue for the public Terms of Service.
3. Official effective date for Terms of Service / Privacy Policy `v2.0.0`.
4. Legal counsel review of heightened minor safeguards in `US-CA`, `GB`, `CA` (including provincial split for Quebec Law 25), `AU`, and `BR` before opening cloud accounts or community features to under-18 users in those jurisdictions.
5. Expansion and counsel verification of additional jurisdictions beyond the current 13 mapped jurisdictions (`OTHER` currently fails closed for cloud/AI).
6. Written legal/contractual resolution for Google Gemini API client-terms compatibility (or permanent removal / Vertex AI migration).
7. Design and legal approval of a Verifiable Parental Consent (VPC) mechanism if Vossan ever intends to offer cloud accounts or AI to users below local digital consent thresholds.
