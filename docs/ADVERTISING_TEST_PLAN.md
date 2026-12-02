# Advertising Test Plan

> Scope: Free Premium ad enablement verification for the existing implementation. Unit/static coverage exists; a fresh browser E2E pass has not been established in this environment.

## 1. Automated coverage that exists

The repository currently includes these relevant tests:

- `src/application/premiumModeAndAds.test.ts`
  - Premium Mode persistence and reload behavior.
  - Free Local-First, Free Premium, and Paid Premium `evaluatePremiumExperience()` outcomes.
  - Premium Mode does not grant ad consent.
  - Consent defaults to `unknown`; legacy implicit `adConsentGranted: true` without a decision timestamp is treated as `unknown`.
  - Explicit grant/denial state and timestamp behavior.
  - `canLoadAdSense()` behavior with granted vs. denied consent.
  - No ad fetch and no script injection when consent is denied.
  - Failure classification for config missing, consent unavailable, offline, no-fill, script error, and corroborated ad-block detection.
  - Essential controls remain accessible when ad-block restriction is active.
- `src/presentation/components/profilePremium.test.tsx`
  - Free Mode renders no `adsense-slot-dashboard_footer`.
  - Free Premium preview renders the ad slot, the ad-consent toggle, and no raw Vite variable names in HTML.
- `src/application/window4Integration.test.ts`
  - Three-tier monetization behavior: Free Local-First, Free Premium, and Paid Premium.

These tests are included in `npm test` via `package.json`.

## 2. Coverage gaps

The following are **not currently covered by dedicated automated tests**:

- Profile switching through a real browser session with an already mounted slot.
- Multi-tab consent changes after reload.
- Browser network-level proof that Local-First and Paid Premium load no ad resources.
- Real AdSense fill/no-fill behavior with approved configuration.

Direct exported validation helpers, environment parsing, duplicate-script prevention, script loading, and post-load consent revocation now have focused runtime/config tests. No coverage percentage is claimed; no coverage tool was run.

## 3. Automated verification to run before activation

- `npm test`
- `npx tsc --noEmit`
- `npm run lint`
- `npm run build`
- `npm run worker:bundle:check`
- `npm run worker:config:check`
- `node --import tsx scripts/verify-dsm.ts`
- `npx tsc` is not required as a separate install step; use `npx tsc --noEmit` only if dependencies are already present.
- `git diff --check`

Record which commands were actually run. Do not mark unexecuted commands as PASS. Phase 5.4 executed the focused ads/runtime tests (53 pass), full `npm test` (410 pass), `npx tsc --noEmit`, `npm run lint`, `npm run worker:bundle:check`, `npm run worker:config:check`, `node --import tsx scripts/verify-dsm.ts`, and `git diff --check`; all passed. `npm run build` passed, but `node e2e/scenario-ads.mjs` was blocked at Chromium bootstrap and executed no assertions.

## 4. Manual browser verification matrix

Use a clean browser profile for each scenario where storage state matters.

| Scenario | Setup | Expected result |
|---|---|---|
| Free Local-First isolation | Premium Mode off | No `<ins class="adsbygoogle">`; no `adsbygoogle.js` request; no `pagead2.googlesyndication.com` request; no `adsbygoogle.push()` initialization. |
| Free Premium unknown consent | Premium Mode on; never set ad consent | No ad script or network request. Slot shows paused/placeholder state only. |
| Free Premium denied consent | Premium Mode on; explicit denial | No ad script or network request after reload or route changes. |
| Free Premium granted consent | Premium Mode on; explicit grant; valid config | Configured eligible slots render `data-ad-client` and `data-ad-slot`; one AdSense script loads. |
| Consent withdrawal | Start granted, then withdraw | Future ad scripts/requests are blocked; after reload state remains denied. |
| Paid Premium isolation | Verified paid entitlement and Premium features active | No ad slot, script, network request, or initialization. |
| Profile switching | Switch Local-First ↔ Free Premium ↔ Paid Premium in one session | Slots unmount/remount only for Free Premium; no lingering ad DOM in Local-First or Paid Premium. |
| Route transitions | Visit Dashboard, Analytics, Challenges, Leaderboard, Community | No duplicate script injection; eligible slots appear only where configured. |
| Missing config | Build with no publisher/slot IDs | Fails closed; no ad request; clean placeholder in Free Premium. |
| Invalid config | Build with malformed publisher/slot values | Invalid values rejected by regex; no ad request; app remains usable. |
| Script failure | Block `adsbygoogle.js` in devtools/network rules | Slot remains usable/fallback; failure classified as script error unless corroborating ad-block evidence exists. |
| AdBlock detection | Use an ad blocker that hides ad containers and blocks ad resources | Warning is accurate; essential account/data/privacy controls remain accessible; no deceptive circumvention. |
| No-fill | Valid configuration but no ad inventory | Slot shows no sponsored placement message; app remains usable. |

## 5. Network requirements for manual checks

In browser DevTools Network panel, filter for:

- `adsbygoogle.js`
- `pagead2.googlesyndication.com`
- other observed AdSense-served ad resources (do not assume `googleads.g.doubleclick.net`; it is not allowlisted by the current CSP)

Expected for Free Local-First and Paid Premium: **none**.

Expected for Free Premium with granted consent and valid config: requests occur only after consent and only for eligible configured placements.

## 6. Failure handling expectations

- Missing/invalid config: `config_missing`; no ad network request.
- Unknown/denied consent: `consent_unavailable`; no ad network request.
- Offline: `network_error`; no endless retries.
- Script load failure without corroboration: `script_error`; no ad-blocker accusation.
- No ad inventory: `no_fill`; no ad-blocker accusation.
- Corroborated ad blocking: `ad_blocked`; optional guidance gate restricts only ad-dependent Premium features, not essential controls.

## 7. Activation gate

Do not activate live advertising until all of the following are true:

- Real AdSense account/site approval is complete.
- Real publisher ID and slot IDs are configured through `VITE_ADSENSE_*` build variables.
- `ads.txt` requirements are satisfied if applicable.
- Legal/consent review is complete for launch regions.
- Automated checks pass on the exact candidate build.
- Browser matrix passes with no resource leakage to Local-First or Paid Premium.
- A rollback path exists: withdraw user consent immediately; rebuild with blank `VITE_ADSENSE_*`; or set `APP_CONFIG.ads.enabled` to `false` and rebuild.

## 8. Phase 5.4 browser evidence policy

The local E2E harness uses `playwright-core`, a locally installed Chromium, synthetic `https://vossan.test`, route interception, deterministic ad mocks, and real-ad request blocking. It must run with the default Chromium sandbox and no escalated permissions. If Chromium fails at process bootstrap, the result is **BLOCKED**, not PASS. Screenshots/evidence written by a failed or non-executing run must not be treated as verification.

Placement assertions cover `dashboard_footer`, `analytics_sidebar`, `challenges_banner`, `leaderboard_banner`, and `community_feed_banner`; reserved dimensions are 90, 96, 90, 90, and 90 px respectively. Free Local-First and Paid Premium must produce no ad DOM, script, or network request. Free Premium must remain ad-free until explicit consent and valid configuration are established. Consent withdrawal must stop future activity; it cannot recall requests already sent.
