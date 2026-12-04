# Monetization Architecture

> Status: advertising core implementation is present; real advertising activation remains disabled. This document describes source behavior and does not claim legal approval or production verification.

## 1. Product matrix

| Product profile | Advertising | Premium features | Source gate |
|---|---|---|---|
| Free Local-First | Never | No | `premiumModeEnabled === false`; `evaluatePremiumExperience()` yields `shouldShowAds === false`; `AdSenseSlot` returns `null`. |
| Free Premium | Yes, subject to configuration and explicit consent | Yes | `premiumModeEnabled === true`, no verified paid entitlement, preview mode available; `AdSenseSlot` then requires consent and valid config. |
| Paid Premium | Never | Yes | Verified `hasPremiumEntitlement === true`; `evaluatePremiumExperience()` yields `shouldShowAds === false`; `AdSenseSlot` returns `null`. |

Advertising eligibility and paid entitlement are independent. A failed or missing entitlement check does not grant ads by itself; it only keeps the user in the free/preview branch. `hasPremiumEntitlement` is not used as an advertising eligibility proxy.

## 2. Configuration and data flow

1. `APP_CONFIG.ads.enabled` in `src/config/appConfig.ts` is currently `false`.
2. `src/infrastructure/ads/adConfig.ts` exports `ADS_ENABLED` from that constant and defines the five placement metadata records.
3. `src/infrastructure/ads/adSenseRuntime.ts` reads build-time `import.meta.env` variables:
   - publisher ID: `VITE_ADSENSE_PUBLISHER_ID`
   - slot IDs: `VITE_ADSENSE_SLOT_DASHBOARD_FOOTER`, `VITE_ADSENSE_SLOT_ANALYTICS_SIDEBAR`, `VITE_ADSENSE_SLOT_CHALLENGES_BANNER`, `VITE_ADSENSE_SLOT_LEADERBOARD_BANNER`, `VITE_ADSENSE_SLOT_COMMUNITY_FEED_BANNER`
   - test flag: `VITE_ADSENSE_TEST_MODE` (consumed in source, documented in `.env.example`, default `false`)
4. Invalid values are discarded:
   - publisher ID must match `^ca-pub-\d{10,20}$`
   - slot IDs must match `^\d{6,16}$`
5. `WebAdAvailabilityService.getConfig(consentGranted)` returns `publisherId`, `slots`, `consentGranted`, and `testMode`.
6. `PremiumContext.recheckAds()` calls `probeAvailability()` only when `services.ads.enabled` is true, Premium Mode is enabled, and no verified paid entitlement is active; it passes the persisted `localState.adConsentGranted`.
7. `AdSenseSlot` reads the same config and renders only when `experience.shouldShowAds` is true.
8. The AdSense script is injected only by `ensureAdSenseScriptLoaded(publisherId, consentGranted)`, after config and consent are valid. It uses `data-meridian-adsense="true"` and a module-level promise to prevent duplicate injection.
9. The rendered `<ins>` receives `data-ad-client`, `data-ad-slot`, `data-ad-format="auto"`, `data-full-width-responsive="true"`, and optionally `data-adtest="on"`.

The app CSP is duplicated between `src/server/security/securityHeaders.ts` and `public/_headers` and must be changed in both places. The current integration establishes `https://pagead2.googlesyndication.com` for `script-src`, `frame-src`, and `connect-src` only. No wildcard, `unsafe-eval`, or broad Google advertising allowlist is used, and the API CSP remains deny-by-default. The runtime script loader, slot renderer, and availability probe all gate on the disabled flag, valid configuration, and explicit consent before touching external resources.

## 3. Why this is client-side only

Advertising is static client delivery. No Worker request, Durable Object call, D1 write, server-side ad decisioning, or background polling is added by the advertising implementation. The only ad-related network activity occurs in the browser after profile, consent, and config gates pass.

## 4. Consent model

`PremiumLocalState` stores:

- `adConsentState?: 'unknown' | 'granted' | 'denied'`
- `adConsentDecidedAtIso?: string | null`
- `adConsentGranted: boolean`

Default state is `unknown` with `adConsentGranted: false`. Legacy `adConsentGranted: true` without an explicit `adConsentDecidedAtIso` is normalized to `unknown`, so it cannot create implicit consent. Consent is separate from third-party AI disclosure consent and from premium entitlement.

Consent withdrawal writes `denied` and blocks future ad script/network activity. Existing provider state cannot be recalled.

## 5. Failure and AdBlock handling

`classifyAdOutcome()` is deterministic and conservative:

- config missing, consent unavailable, offline, no-fill, and generic script failures are never classified as ad blocking;
- ad-block detection requires corroborating evidence such as successful same-origin/network probe plus blocked ad resource, or blocked ad resource plus hidden bait element;
- `AdBlockPremiumGate` restricts only ad-dependent Premium features; core profile/settings/export/deletion/privacy controls remain accessible.

`AdSenseSlot` uses reserved heights and `data-ad-status` observation to reduce layout shift and show honest fallback messages for `no_fill` and failures.

## 6. Operational states

| State | Meaning |
|---|---|
| Implemented | Source code and tests exist for gating, slot rendering, script loading, and classification. |
| Configured | False by default. Real `VITE_ADSENSE_*` values must be supplied at build time. |
| Tested | Unit/static tests (415 passing) and `npm run ads:config:check` pass locally. Sandboxed browser E2E (`node e2e/scenario-ads.mjs`) passed 32/32 assertions against kill-switch-disabled `dist/`; active rendered ad-slot visuals are not browser-verified while `APP_CONFIG.ads.enabled` is `false`. |
| Production-verified | False. No approved AdSense account/site verification, real ad serving, or deployed runtime verification was performed. |

## 7. Rollback and immediate disablement

- Withdraw user consent to stop future ad activity on that device.
- Rebuild with blank `VITE_ADSENSE_*` values to fail closed.
- Set `APP_CONFIG.ads.enabled = false` for the authoritative source kill switch, or clear every `VITE_ADSENSE_*` value to fail closed, then rebuild and redeploy.

All Vite changes require a new frontend build because `import.meta.env` values are inlined at build time.
