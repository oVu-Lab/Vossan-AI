# Vossan AI — Monetization Policy Conflict

**Date:** 2026-12-02  
**Purpose:** Document the exact conflict between free Premium access, disabled advertising, implemented billing paths, and product/legal documentation.  
**Status:** NEEDS OWNER DECISION — No business policy change has been made.

---

## Executive Summary

**Owner plan decision recorded (December 3, 2026) — three-plan structure:** **Free** (advertising), **Free Premium** (advertising), **Premium** (paid, no advertising). No entitlement difference between Free and Free Premium is authorized, and none may be invented. Live advertising remains **disabled** in source, so the ad-supported description of Free and Free Premium is intended structure, not current behavior; the decision does **not** authorize enabling advertising or integrating an advertising provider.

**Remaining runtime conflict — NOT resolved.**
The current implementation grants free access to Premium backend features via `PREVIEW_PREMIUM_FREE_FOR_ALL=true` in all Wrangler environments (root, preview, and production) while advertising is globally disabled (`APP_CONFIG.ads.enabled=false`). Product documentation describes Free Premium as an ad-supported production default, legal drafts described paid subscriptions as planned/future or not active even though Stripe Checkout and webhook code paths exist in source. (The drafts have since been updated to the three-plan structure without claiming billing or advertising is live.)

These positions are inconsistent. Recording the plan decision does not align runtime: no source or configuration change has been made. `PREVIEW_PREMIUM_FREE_FOR_ALL` remains unchanged, and advertising remains disabled. Aligning runtime with the recorded plan requires owner authorization, counsel review of advertising and billing terms, and an authorized operator. **P1-6 remains BLOCKED.**

---

## Exact Conflicting Statements and Implementation Rules

### Conflict 1 — Free Premium access is enabled, advertising is disabled

**Source implementation 1:**
- File: `wrangler.worker.jsonc`
- Lines: 79, 142, 206
- Rule: `PREVIEW_PREMIUM_FREE_FOR_ALL: "true"` in root, preview, and production

**Source implementation 2:**
- File: `src/server/cloudflare/authService.ts`
- Lines: 463–465
- Rule: `isPreviewPremiumFreeForAll()` returns true unless the environment value is exactly `'false'`

**Source implementation 3:**
- File: `src/server/cloudflare/premiumRoutes.ts`
- Lines: 761–768
- Rule: `authorizedForPremiumBackend = auth.user.hasPremiumEntitlement || auth.previewModeFreeForAll`
- Effect: An authenticated account without paid entitlement can use Premium backend routes when preview-free mode is enabled

**Source implementation 4:**
- File: `src/config/appConfig.ts`
- Line: 34
- Rule: `ads.enabled: false`
- Effect: No ad SDK or ad requests are made

**Product documentation:**
- File: `docs/PRODUCT_SPEC.md`
- Lines: 18–25
- Statement: “Free Premium (Ad-Supported, Production Default via `PREVIEW_PREMIUM_FREE_FOR_ALL=true`)”
- Statement: Non-intrusive ad placeholders displayed in designated slots
- Statement: Paid Premium is a future ad-free upgrade

**Conflict:** Product documentation says free Premium is ad-supported and is the production default. Actual configuration grants free Premium in production but disables all advertising. Users receive Premium backend features without the stated supporting monetization mechanism.

---

### Conflict 2 — Legal drafts describe billing as planned/not active while source implements billing paths

**Privacy Policy:**
- File: `docs/legal/PRIVACY_POLICY_DRAFT.md`
- Lines: 14–15
- Statement: “paid billing is not active”
- Statement: “Premium Plan (planned paid subscription) — pricing, billing intervals, and payment processing are not implemented or active”

**Terms of Service:**
- File: `docs/legal/TERMS_OF_SERVICE_DRAFT.md`
- Line: 19
- Statement: “Payment is processed by Stripe Checkout. Subscription activation depends on verified Stripe webhook events; a checkout redirect alone never grants Premium.”
- Line: 49
- Heading: “Paid subscriptions (future)”
- Line: 51
- Statement: Terms requiring legal review include price, billing period, renewal, cancellation, refunds, taxes, chargebacks, entitlement timing, and consumer withdrawal rights

**Source implementation:**
- File: `src/server/cloudflare/premiumRoutes.ts`
- Lines: 703–746
- Implementation: `POST /api/billing/checkout` creates hosted Stripe Checkout sessions
- Implementation: `POST /api/billing/portal` creates Stripe Billing Portal sessions
- Lines: 194–199
- Implementation: `POST /api/billing/webhook` verifies Stripe signatures

**Conflict:** The Privacy Policy says payment processing is not implemented or active. The Terms describe Stripe Checkout behavior. Source contains implemented checkout, portal, and webhook routes.

---

### Conflict 3 — “Preview” variable is configured as production default

**Variable name:** `PREVIEW_PREMIUM_FREE_FOR_ALL`  
**Production configuration:** `wrangler.worker.jsonc` line 206 sets it to `"true"`  
**Source implementation:** `isPreviewPremiumFreeForAll()` applies whenever the value is not `"false"`, regardless of environment

**Conflict:** The variable name suggests preview-only behavior, but it is configured in production and implemented as a general entitlement grant. This creates ambiguity about whether the production free-Premium posture is intentional, temporary, or an accidental carryover.

---

## Affected Code Locations

| Area | File | Lines | Current Behavior |
|---|---|---:|---|
| Premium free mode configuration | `wrangler.worker.jsonc` | 79, 142, 206 | `PREVIEW_PREMIUM_FREE_FOR_ALL=true` in root, preview, production |
| Free mode evaluation | `src/server/cloudflare/authService.ts` | 463–465 | Returns true unless value is exactly `false` |
| Premium backend authorization | `src/server/cloudflare/premiumRoutes.ts` | 761–768 | Entitlement OR preview-free grants backend access |
| Advertising kill switch | `src/config/appConfig.ts` | 34 | Ads globally disabled |
| Ad runtime gating | `src/infrastructure/ads/adSenseRuntime.ts` | 206 | No ad script/network when ads disabled |
| Ads UI gating | `src/presentation/context/PremiumContext.tsx` | 437–466 | Ad logic only runs when ads enabled |
| Stripe checkout | `src/server/cloudflare/premiumRoutes.ts` | 703–746 | Checkout and portal routes implemented |
| Stripe webhook | `src/server/cloudflare/premiumRoutes.ts` | 194–199 | Signed Stripe webhook verification |
| Product positioning | `docs/PRODUCT_SPEC.md` | 18–25 | Free Premium described as ad-supported production default |
| Privacy draft | `docs/legal/PRIVACY_POLICY_DRAFT.md` | 14–15 | Paid billing described as not implemented or active |
| Terms draft | `docs/legal/TERMS_OF_SERVICE_DRAFT.md` | 19, 49, 51 | Stripe Checkout described, subscriptions labeled future |

---

## Actual User-Facing Consequences

### Current Free User Experience
- Local-first use requires no account and makes no Worker API calls.
- Opting into Premium Mode with an account currently grants access to Premium backend features when `PREVIEW_PREMIUM_FREE_FOR_ALL=true`.
- No ad SDK is loaded and no ad request is made because `APP_CONFIG.ads.enabled=false`.
- UI copy that says Free Premium requires ads to be enabled is not triggered because ads are disabled at the build-time kill switch.

### Current Paid User Experience
- Stripe Checkout and Billing Portal source paths exist.
- Subscription activation depends on verified Stripe webhook events in source.
- Legal drafts do not consistently describe the billing posture.
- Price, billing period, renewal, cancellation, refund, tax, chargeback, withdrawal-right, and entitlement-timing terms remain unresolved.

### Current Business Consequences
- Premium backend features are available without paid entitlement or advertising revenue.
- Documentation advertises an ad-supported model that is not active.
- Legal documents contain contradictory billing status claims.
- A public deployment could be challenged as offering services under undisclosed or inconsistent terms.

---

## Available Resolution Options

### Option A — Keep free Premium permanently free and keep ads disabled

**Implementation:**
- Set `PREVIEW_PREMIUM_FREE_FOR_ALL=true` in production
- Keep `APP_CONFIG.ads.enabled=false`
- Remove or rewrite “ad-supported” claims in product docs
- Decide whether paid Premium is retired, donation-based, or retained for non-ad benefits
- Update legal drafts to describe actual billing posture

**Technical changes required:**
- Potentially rename or document `PREVIEW_PREMIUM_FREE_FOR_ALL`
- Update product and legal documentation
- Decide whether to leave billing source paths present but inactive

**Trade-offs:**
- Preserves “no paywalls” product principle
- Avoids live advertising and ad-related privacy/legal work
- Removes an advertised revenue mechanism
- Requires clarity on why paid Stripe paths remain in source

**Recommendation:** This is the lowest-risk technical posture, but it requires an explicit owner decision about sustainability and paid Premium status.

---

### Option B — Activate ad-supported Free Premium

**Implementation:**
- Keep `PREVIEW_PREMIUM_FREE_FOR_ALL=true`
- Change `APP_CONFIG.ads.enabled=true` via reviewed source change
- Configure valid `VITE_ADSENSE_*` slot IDs
- Complete legal review for advertising disclosures, consent, and third-party processing
- Complete active ad-slot browser verification
- Publish updated product/legal docs

**Technical changes required:**
- Source change to enable ads
- Build-time environment configuration
- Re-run Ads E2E and add live visual verification
- Update legal consent documents and third-party disclosures

**Trade-offs:**
- Aligns with current product documentation
- Creates advertising revenue path
- Introduces significant legal, privacy, UX, and operational obligations
- Contradicts the explicit constraint to keep advertising disabled unless owner approves

**Recommendation:** Not recommended under current constraints because advertising must remain disabled.

---

### Option C — Require paid Premium for Premium backend features

**Implementation:**
- Set `PREVIEW_PREMIUM_FREE_FOR_ALL=false` in production
- Keep `APP_CONFIG.ads.enabled=false`
- Finalize price, billing period, renewal, cancellation, refund, tax, chargeback, withdrawal-right, and entitlement-timing terms
- Obtain legal approval
- Update product and legal docs

**Technical changes required:**
- Change production `PREVIEW_PREMIUM_FREE_FOR_ALL` to `false`
- Verify entitlement enforcement in production
- Align docs with paid-only posture

**Trade-offs:**
- Aligns with paid Premium source paths
- Removes unsupported free backend access
- Introduces paywall for sync/leaderboard/community
- Conflicts with “Free to Use” / “no paywalls” product principles
- Requires complete subscription terms and legal approval

**Recommendation:** Technically straightforward, but a significant product-policy change requiring explicit owner approval.

---

### Option D — Keep current public posture but label it as a limited beta/preview

**Implementation:**
- Keep `PREVIEW_PREMIUM_FREE_FOR_ALL=true`
- Keep `APP_CONFIG.ads.enabled=false`
- Publicly state that Premium backend features are temporarily free during a defined beta period
- Define end date or transition criteria
- Update legal and product docs

**Technical changes required:**
- Documentation-only changes unless a time-limited flag is added
- Potentially add configurable beta period if owner requires automatic expiry

**Trade-offs:**
- Matches current source behavior
- Avoids enabling ads
- Provides a transition path
- Requires owner to define beta scope, timing, and conversion plan

**Recommendation:** Potentially viable if the owner wants to preserve current behavior without committing to permanent free Premium.

---

## Recommended Option and Reasoning

**Recommended option:** Option A or Option D, depending on the owner’s long-term product intent.

**Reasoning:**
- Both options preserve the explicit constraint that advertising remains disabled.
- Both avoid introducing new monetization behavior without approval.
- Option A best matches the product principle of free access without manipulation or paywalls.
- Option D best matches the current configuration and gives the owner time to decide the commercial model.

**Not recommended now:**
- Option B is not permissible under the current instruction to keep advertising disabled.
- Option C changes Premium entitlements and introduces a paywall, which requires explicit owner approval and legal completion of subscription terms.

---

## Exact Decision Required From the Owner

The owner must choose one of the following before deployment:

1. **Permanent free Premium, ads disabled**
   - Confirm that Multi-Device Sync, Leaderboard, and Community remain free permanently
   - Confirm paid Stripe paths are inactive, removed, or retained only for another approved purpose
   - Approve documentation updates removing “ad-supported” claims

2. **Temporary free Premium beta, ads disabled**
   - Define beta scope
   - Define beta end date or transition criteria
   - Approve documentation updates describing the beta
   - Decide what happens when beta ends

3. **Paid-only Premium, ads disabled**
   - Approve `PREVIEW_PREMIUM_FREE_FOR_ALL=false` in production
   - Approve paid entitlement enforcement
   - Approve all subscription terms
   - Obtain legal review before launch

4. **Ad-supported Free Premium**
   - Explicitly approve enabling advertising
   - This supersedes the current no-ad constraint
   - Requires legal review, ad configuration, browser verification, and documentation updates

**No code, configuration, pricing, entitlement, or advertising change has been made in this review.**

---

## Current Status

**Monetization Policy Status:** NEEDS OWNER DECISION

**Release impact:** This conflict is a release blocker. The owner’s decision is required before legal documents and public claims can be made accurate.

**Implemented in this task:** None. Advertising remains disabled, pricing unchanged, Premium entitlements unchanged, and monetization behavior unchanged.
