# Vossan AI — Owner Release Decision Package

**Date:** 2026-12-02
**Purpose:** Organize all unresolved human, legal, and business decisions required before release.
**Release status:** **NOT READY — DO NOT DEPLOY**

No operator identity, contact details, support commitments, legal conclusions, prices, entitlements, advertising policy, or payment behavior have been invented or changed.

---

## A. Operator Identity

| Decision | Current evidence | Required decision | Professional review? |
|---|---|---|---|
| Legal operator name | Placeholder in `docs/legal/TERMS_OF_SERVICE_DRAFT.md` and `docs/legal/PRIVACY_POLICY_DRAFT.md` | Provide exact legal entity name | No |
| Registered address | Placeholder in legal drafts | Provide actual registered address | No |
| Governing law and venue | Placeholder in ToS | Select governing law and venue | Yes |
| Effective dates | Not set | Set document effective dates and ownership | Yes |
| Official privacy/support contacts | Placeholder in legal drafts | Provide verified contact email and responsibilities | No |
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

**No-new-information constraint:** If legal review concludes that date of birth, age questionnaires, country/region onboarding, guardian identity, IP-based jurisdiction inference, eligibility questionnaires, or other new personal information collection is mandatory, document the conflict as a blocker. Do not implement it without explicit owner authorization.

---

## C. Monetization

| Decision | Current evidence | Required decision | Owner action |
|---|---|---|---|
| Free vs Premium boundary | `PREVIEW_PREMIUM_FREE_FOR_ALL=true` in all Wrangler environments | Decide final posture; do not change without approval | Approve or reject current posture |
| Advertising | `APP_CONFIG.ads.enabled=false`; ad requests disabled | Keep advertising disabled | Confirm prohibition until explicit authorization |
| Premium billing policy | Stripe code paths exist; terms incomplete | Approve billing terms | Legal review + owner approval |
| Legal doc consistency | Privacy describes Premium as planned/not active; Terms describe Stripe | Reconcile with approved posture | Counsel update after owner decision |
| Unresolved conflict | Free Premium active with ads disabled | Choose: paid-only, free-with-ads (requires policy work), or another approved model | Owner decision required |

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
