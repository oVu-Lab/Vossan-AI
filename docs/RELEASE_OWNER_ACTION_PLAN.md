# Vossan AI — Release Owner Action Plan

**Date:** 2026-12-04 CST  
**Status:** NOT READY — DO NOT DEPLOY  
**Purpose:** Actionable owner, counsel, provider, physical-testing, and production-verification plan for all remaining mandatory blockers.

## Sequence

1. Resolve identity and legal basics (P0-1, P0-2).
2. Decide monetization posture and subscription terms (P0-7, P1-6).
3. Obtain counsel approval for policies, minors, jurisdictions, transfers, and provider terms (P0-3 through P0-8).
4. Assign operational ownership and contacts (P1-11, P1-12, P1-15, P1-16, P1-18, P1-19).
5. Complete physical-device and screen-reader testing (P1-3, P1-4, P1-5).
6. Perform authorized production verification and live-provider checks (P0-9, P1-2, P1-20 through P1-23).
7. Re-run the full release gate only after the above evidence exists.

## Owner decisions

| ID | Decision required | Choices and consequences | Recommended next action |
|---|---|---|---|
| P0-1 | Provide legal entity name, registered address, official privacy/support contacts, governing law, venue, and effective dates. | Leaving placeholders blocks publication; invented values are prohibited. | Supply verified values through counsel-reviewed forms. |
| P0-7 / P1-6 | Approve final monetization posture. Current config grants free Premium (`PREVIEW_PREMIUM_FREE_FOR_ALL=true`) while ads remain disabled. | Paid-only requires terms and live billing verification; free-with-ads requires policy/config work; another model requires explicit specification. Ads remain disabled until authorized. | Choose one posture in writing and direct counsel/config updates. |
| P1-11 | Name support owner, contact channel, and escalation path. | Documentation-only support cannot be claimed as an operational capability. | Assign primary and backup contact; publish only verified details. |
| P1-12 | Name incident owner and escalation authority. | Without authority, revocation/counsel/user notification cannot be executed reliably. | Assign incident owner and counsel contact path. |
| P1-15 | Approve refund/dispute authority and billing support workflow. | Local webhook correctness does not authorize refunds or support promises. | Define authority and recording standard; then enable observability. |
| P1-16 | Identify official provider status sources and communication channel. | Without this, outage notices would be speculative. | Name status sources and owner. |
| P1-18 | Enforce named production access roles, 2FA, and offboarding. | Shared/unaudited access is an unacceptable release posture. | Complete Cloudflare access review. |
| P1-19 | Approve availability, rollback, and recovery targets. | No RPO/RTO may be claimed before approval and testing. | Set targets, then run the production drill. |

## Counsel decisions

- Approve ToS and Privacy Policy after operator identity is supplied.
- Decide GDPR/UK GDPR, CCPA/CPRA, COPPA, ePrivacy, consumer protection, and AI transparency positions.
- Resolve minor access rules without adding prohibited new personal-information collection; document conflicts instead.
- Review jurisdiction rules without inferring jurisdiction from IP.
- Execute or record DPAs, SCCs, transfer assessments, and provider agreements.
- Reconcile Privacy “Premium planned/not active” language, Terms “future” language, and actual billing configuration after the owner selects a posture.
- Approve retention periods currently marked proposed (90-day lifecycle audit, 365-day tombstone).

## Provider and external actions

- Confirm Cloudflare, Stripe, Turnstile, Gemini, and custom-provider terms and processing arrangements.
- Preserve Gemini 18+ and regional eligibility restrictions and third-party disclosures.
- Do not bypass provider age requirements or declare unverified provider approval.
- Verify real Gemini key validity, model availability, quota, and streaming in an authorized non-production environment.

## Physical and screen-reader actions

- Test on physical iPhone/iPad Safari and Android Chrome at 100% and 200% zoom.
- Run VoiceOver and TalkBack through welcome, public pages, settings, AI setup, coach, and destructive dialogs.
- Verify focus restoration, tab containment, announcements, text spacing, and reflow at 320 CSS pixels.
- Record device/browser/OS versions, steps, expected result, actual result, and evidence.

## Production verification

- Authorize a maintenance window and named operator.
- Verify deployed bindings, secrets presence only, environment variables, D1 applied migrations, CORS/CSRF/Turnstile behavior, health endpoints, error redaction, and rollback readiness.
- Use `docs/PRODUCTION_VERIFICATION_PLAN.md` and do not expose secret values.
- Do not execute migrations or modify production data under this task.

## Completion rule

Every action above must return dated evidence and an owner. Documentation alone does not resolve a blocker. The release verdict remains **NOT READY** until all mandatory blockers are RESOLVED.
