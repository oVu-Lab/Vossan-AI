# Vossan AI — Open-Source BYOK + Ad-Supported Free Premium + Paid Premium Release Triage

**Date:** 2026-12-05  
**Product Model:**
1. **Free Local-First (Open Source, Apache 2.0, BYOK):** Browser-only (`IndexedDB`), user-supplied AI keys (`DirectBrowserAIProvider`), zero server calls, zero ads.
2. **Free Premium (Ad-Supported):** Users opt in to **enable ads (Google AdSense)** to unlock hosted **Sync & Community** without paying.
3. **Paid Premium (Ad-Free):** Paid subscription (Stripe) unlocks hosted **Sync & Community** with **no ads**.

**Baseline Register:** [`docs/RELEASE_BLOCKER_REGISTER.md`](./RELEASE_BLOCKER_REGISTER.md) (33 total items: 5 RESOLVED, 28 OPEN/PARTIAL/BLOCKED)

---

## 1. Why This Triage Exists

Separating the **Apache 2.0 Open-Source BYOK client** from the **optional hosted tier (Ad-Supported Free Premium / Paid Ad-Free Premium)** clarifies which blockers are genuinely required:
- The **local-first BYOK workspace** needs no server compliance, no DPAs, and is covered "AS IS" by Apache 2.0 `LICENSE`.
- The **hosted Sync/Community tier** carries real obligations for **Google AdSense**, **Stripe billing**, **operator identity**, and **youth/ad privacy**.

---

## 2. Verified Code-vs-Doc Mismatches Found Today (2026-12-05)

1. **Ads flag vs. legal drafts (`src/config/appConfig.ts:44` vs. `docs/legal/`):**
   - `src/config/appConfig.ts:44` has `ads.enabled: true` (matching the Ad-Supported Free Premium model, currently fail-closed until `VITE_ADSENSE_SLOT_*` IDs are published).
   - However, `docs/legal/PRIVACY_POLICY_DRAFT.md:16`, `docs/legal/TERMS_OF_SERVICE_DRAFT.md:27`, and `docs/MONETIZATION_POLICY_CONFLICT.md` still claim live advertising is disabled (`ads.enabled: false`).
   - **Action:** Keep `ads.enabled: true` in `src/config/appConfig.ts`, and update the legal drafts + `MONETIZATION_POLICY_CONFLICT.md` to accurately reflect **Ad-Supported Free Premium (pending AdSense slot/approval)** vs. **Paid Ad-Free Premium**.
2. **Free-for-all backend flag (`wrangler.worker.jsonc:79,142,206`):**
   - `PREVIEW_PREMIUM_FREE_FOR_ALL: "true"` currently grants backend Sync/Community access to all logged-in accounts even before AdSense slots or Stripe billing are live.
   - **Action:** Keep `"true"` only if launching as a labeled Free Beta; once Ad-Supported Free Premium & Paid Premium go live, enforce ad-opt-in or paid entitlement rather than unconditional free access.
3. **Stale placeholder reference (`docs/LEGAL_AND_PROVIDER_REVIEW_PACKAGE.md`):**
   - Still claims `TERMS_OF_SERVICE_DRAFT.md:5-6` and `PRIVACY_POLICY_DRAFT.md:5-6` contain `[LEGAL ENTITY NAME]` placeholders, which were already replaced on 2026-12-03.

---

## 3. Blocker Triage: What Is Actually Needed vs. Overkill

### A. Really Needed Before Public Monetized Launch (True Blockers — 7 Groups)

| Register IDs | Item | Why It's Actually Needed & Practical Action |
|---|---|---|
| **P0-1, P0-6** | **Operator Identity & Jurisdiction (Stripe + AdSense)** | Pure open-source BYOK needs no company, **but both Stripe and Google AdSense require a real legal/individual identity and state/country** (e.g., sole proprietor). Replace "no registered entity + anonymous guardian" with the real account holder's sole-proprietor identity and select one U.S. state for Governing Law. |
| **Ads Launch Gate** | **Google AdSense Approval, Slot IDs & Consent** | Because Free Premium is unlocked via ads: (1) complete AdSense site/account approval and configure `VITE_ADSENSE_SLOT_*` IDs; (2) verify `AdConsent` + `AdBlockPremiumGate` behavior in browser; (3) disclose AdSense cookies/personalized vs. non-personalized ads in Privacy Policy (ePrivacy / GDPR / CPRA). |
| **P0-7, P1-6, P1-7, P1-8** | **Paid Tier Pricing, Auto-Renewal & Doc Alignment** | Define Paid Premium (ad-free) price, billing interval, cancellation flow, and refund policy (FTC 16 CFR Part 425 / ROSCA). Align `PREVIEW_PREMIUM_FREE_FOR_ALL`, `PRODUCT_SPEC.md`, `PRIVACY_POLICY_DRAFT.md`, and `TERMS_OF_SERVICE_DRAFT.md`. |
| **P0-2** | **Scoped Legal Review (ToS & Privacy)** | Have counsel review a focused ToS/Privacy covering: (1) Apache 2.0 / BYOK "as-is" boundary; (2) Ad-Supported Free Premium (AdSense disclosures & ad-unlock rules); (3) Paid Ad-Free Premium (Stripe). |
| **P0-5** | **Minors & Ad-Privacy Boundary** | Ad monetization triggers stricter rules for minors (e.g., CPRA under-16 opt-in for ad sharing, AdSense child-directed restrictions, COPPA). Restrict Free Premium (ad-supported), Community, and Paid Premium to **18+ (or 13+ with non-personalized ads / no under-13 accounts)** and remove student/child-oriented test fixtures or copy if needed. |
| **P0-9, P1-2, P1-20, P1-21, P1-22** | **Production Smoke Verification** | Verify live Cloudflare Worker/D1 bindings & migrations, Turnstile production hostname (`vossan-ai.pages.dev`), live AdSense slot rendering, and 1 real Stripe checkout + webhook cycle. |
| **P1-13, P1-15** | **Account Deletion Cron & Billing Support** | Ensure Cloudflare Worker has a working scheduled cleanup path for account deletion and monitor `vossan.contact@gmail.com` for Stripe refunds/disputes/deletion requests. |

### B. Can Be Simplified or Deferred (Not Hard Launch Blockers for OSS + Indie Hosted)

| Register IDs | Item | Why It Can Be Simplified / Deferred |
|---|---|---|
| **P0-4, P0-8** | **Executed Paper DPAs / SCCs** | Indie/OSS operators do **not** negotiate bespoke paper DPAs with Cloudflare, Stripe, or Google. Accept their standard **online/click-through DPAs** in each dashboard and record the acceptance date. |
| **P0-3** | **50-State Counsel Applicability Memo** | Most U.S. state comprehensive privacy laws trigger only above high thresholds ($25M+ revenue or 100k+ state residents). Keep "no data sale", ad-consent opt-out, and export/delete working; defer 50-state legal memos until approaching thresholds. |
| **P1-3, P1-4, P1-5** | **Full Physical-Device & Screen-Reader WCAG Audit** | Automated public-route WCAG 2.2 AA DOM checks already pass 7/7 with 44px targets and contrast fixes. Treat full physical-device assistive-tech matrix testing as post-launch iteration. |
| **P1-11, P1-12, P1-16, P1-17, P1-18, P1-19** | **Enterprise Ops / Incident / SRE Runbooks** | Formal incident tooling, vendor-outage SLAs, staff offboarding, and formal RTO/RPO drills are enterprise overkill for an indie/OSS hosted tier. Rely on Cloudflare logs, D1 backups, and `vossan.contact@gmail.com`. |
| **P1-23** | **Live Gemini Provider Matrix** | Because Gemini is **BYOK** (user brings their own key directly from browser), run one smoke test with a real key; ongoing quota/terms belong to the user's Google account. |

---

## 4. Recommended Two-Phase Release Path

1. **Phase 1 — Ship Open-Source BYOK Today (Minimal Blocker Path):**
   - Keep local-first BYOK active with zero server calls.
   - Keep hosted Sync/Community either gated behind a clearly labeled `Beta / Preview` flag or disabled until AdSense & Stripe are ready.
2. **Phase 2 — Enable Ad-Supported Free Premium + Paid Ad-Free Premium:**
   - Complete the **7 True Blocker groups** in Section 3A above (real operator identity for Stripe + AdSense, AdSense slot IDs + consent disclosure, Paid Premium pricing/cancellation terms, youth/ad privacy boundary, production smoke test, and deletion cron).
