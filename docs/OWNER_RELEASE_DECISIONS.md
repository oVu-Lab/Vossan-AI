# Vossan AI — Owner Release Decision Package

**Date:** 2026-12-03
**Purpose:** Organize all unresolved human, legal, and business decisions required before release.
**Release status:** **NOT READY — DO NOT DEPLOY**

No registered entity, registered business name, registered address, business registration number, operator residence, guardian personal identity, or legal authority has been invented, and no legal conclusion has been drawn. Owner-provided decisions are recorded below and are **not** legal approvals.

**Operator identity — OWNER DECISION RECORDED (December 3, 2026):** Vossan AI will **not** be registered as a company at this stage. "Vossan AI" is used only as a public-facing product and website name. No registered company, LLC, corporation, registered business name, registered address, or registration number exists or may be asserted. The owner assigns operational responsibility to the guardian associated with the Vossan AI email account. This is recorded as an **owner-provided responsibility assignment**; the guardian's personal identity is not disclosed here and independent legal authority is not claimed. Only the contact email already documented in the project may be published.

**Effective date for this documentation revision:** December 3, 2026 (owner-provided; not evidence of legal review or approval).

---

## A. Operator Identity

| Decision | Current evidence | Required decision | Professional review? |
|---|---|---|---|
| Registered entity | Placeholder in legal drafts | **No registered company at this stage** (owner, Dec 3 2026). Publish "Vossan AI" as a product/website name only; do not assert any registered entity | Counsel |
| Registered business name / address / registration number | Placeholder in legal drafts | **None exists; none may be invented.** Counsel to confirm what, if any, publication disclosure is valid for an unregistered operator | Counsel |
| Operator responsibility assignment | Not documented | **Recorded:** operational responsibility assigned by owner to the guardian associated with the Vossan AI email account; guardian identity not disclosed; authority not independently verified | Counsel |
| Governing law and venue | Placeholder in ToS | **OPEN — no state provided.** Owner specified United States as the intended country-level jurisdiction only. Counsel must select, or document that no defensible selection is possible on available facts | Counsel |
| Effective dates | Not set | **Set by owner:** December 3, 2026 for this revision. Not proof of review | Counsel |
| Official privacy/support contacts | Project-documented contact email only | Publish only the existing project contact email; do not invent contacts | Counsel |
| Document ownership | Not assigned | Assign owner for legal document updates | No |

---

## B. Legal Review

| Decision | Current evidence | Required action | Qualified legal review required? |
|---|---|---|---|
| Terms of Service approval | Draft only; no approval | Approve final ToS | Yes |
| Privacy Policy approval | Draft only; no approval | Approve final Privacy Policy | Yes |
| GDPR/UK GDPR position | No legal opinion | Determine applicability and obligations | Yes |
| CCPA/CPRA position | No legal opinion | Determine applicability and obligations | Yes |
| COPPA/minor requirements | Provider-scoped age confirmation; no global gate | Resolve minor policy without new prohibited collection | Yes |
| Jurisdiction-specific minor thresholds | No jurisdiction inference and no rules | Define applicable rules | Yes |
| ePrivacy/consent | Consent UI exists; no legal approval | Approve consent posture | Yes |
| Consumer protection rights | Not reviewed | Review withdrawal/refund/disclosure requirements | Yes |
| AI transparency | Docs and consent text exist; no legal approval | Review disclosures | Yes |
| Third-party provider terms | Policies listed; no execution status | Review and approve Cloudflare, Stripe, Turnstile, AI provider terms | Yes |
| Data processing agreements | No executed DPAs/SCCs | Execute required agreements | Yes |
| Payment/subscription requirements | Terms incomplete | Review price, renewal, cancellation, refund, tax, chargebacks, entitlement timing | Yes |

**Strict no-new-information constraint (product requirement, reaffirmed):** no state/country selection at onboarding, no address/residence, no date of birth or age range, no IP-based jurisdiction inference, no guardian identity, no new eligibility questionnaire, no analytics or tracking to infer location, and no replacement age/location verification workflow. Existing provider-specific eligibility safeguards (Gemini 18+ declaration; custom-provider fail-closed) are preserved, and no global 18+ gate is introduced.

**If legal review concludes** that date of birth, age questionnaires, country/region onboarding, guardian identity, IP-based jurisdiction inference, eligibility questionnaires, or other new personal information collection is mandatory, document the conflict as a blocker. Do not implement it without explicit owner authorization.

---

## C. Monetization

| Decision | Current evidence | Required decision | Owner action |
|---|---|---|---|
| Plan structure (**DECIDED — owner, Dec 3 2026**) | Three plans intended: **Free** (advertising), **Free Premium** (advertising), **Premium** (paid, no advertising) | Record exactly as decided; do not invent additional entitlement differences between Free and Free Premium | None — recorded |
| Free vs Premium entitlement boundary | `PREVIEW_PREMIUM_FREE_FOR_ALL=true` in all Wrangler environments | No entitlement difference between Free and Free Premium is authorized or to be described | **CONFLICT:** runtime currently grants Premium backend features to all accounts while ads are disabled. Config is unchanged under this task; owner/counsel must approve any change |
| Advertising (runtime) | `APP_CONFIG.ads.enabled=false` | **Remains disabled.** The three-plan decision documents intended structure only; it does not authorize enabling ads or integrating a provider | Separate owner authorization + provider approval + legal review required |
| Premium billing policy | Stripe code paths exist; terms incomplete; state auto-renewal/cancellation statutes apply | Approve billing terms | Legal review + owner approval; P0-7 remains BLOCKED |
| Legal doc consistency | Legal drafts described Premium as planned/not active | Update drafts to the three-plan structure without claiming billing or advertising is live | Counsel approval still required |

---

## D. Operational Commitments

| Decision | Current evidence | Required decision | Do not claim |
|---|---|---|---|
| Support response expectations | No staffed support process | Define channel, owner, coverage | Do not invent support hours or SLAs |
| Incident handling responsibility | Audit logs exist; no incident ownership | Assign incident owner and escalation path | Do not claim on-call coverage |
| Data deletion requests | In-product deletion exists; delayed purge executor absent | Define retention exceptions and verification standard | Do not claim complete erasure beyond implemented behavior |
| Backup and recovery responsibility | Backup retrieval/integrity exists; no restore-apply or recovery drill | Assign backup owner and test recovery | Do not claim RPO/RTO or tested recovery |
| Billing disputes | Webhook handling exists; no dispute workflow | Assign billing/dispute authority | Do not promise refunds without approval |
| Operator access control | No named roles, 2FA, or offboarding evidence | Assign production access owners | Do not claim audited access control |
| Error monitoring | Workers observability enabled; no external alerting | Define monitoring and alert ownership | Do not claim monitored 24/7 |

---

## Release Gate Rule

Release remains **NOT READY — DO NOT DEPLOY** until every decision above is resolved, qualified legal review is obtained where required, and production verification is executed by an authorized operator. Passing automated tests is not sufficient.
