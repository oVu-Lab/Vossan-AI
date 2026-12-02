# AdSense Enablement Runbook

> Status: **core implementation present; activation disabled (build-time kill switch).**
>
> This runbook describes the current source behavior, build-time configuration contract, and validation only. It does not authorize public release or live advertising. Publisher ID `ca-pub-7845634971708717` is committed in `wrangler.jsonc` and `wrangler.pages.jsonc` solely for build-time site verification (`dist/ads.txt` and `<meta name="google-adsense-account">`), while `APP_CONFIG.ads.enabled` remains `false` and no `VITE_ADSENSE_SLOT_*` IDs or credentials are committed.

## 1. What is implemented

The existing Free Premium advertising path is composed of:

- `src/domain/adContracts.ts` — ad placement and failure-state contracts.
- `src/config/appConfig.ts` — `APP_CONFIG.ads.enabled`, currently hardcoded to `false`.
- `src/infrastructure/ads/adConfig.ts` — `ADS_ENABLED = APP_CONFIG.ads.enabled`, placement metadata, and `DisabledAdProvider`.
- `src/infrastructure/ads/adSenseRuntime.ts` — environment configuration, validation, consent gate, script loader, ad-block/failure classification, and `WebAdAvailabilityService`.
- `src/presentation/components/AdSenseSlot.tsx` — the `<ins class="adsbygoogle">` slot and the `AdBlockPremiumGate` guidance UI.
- `src/bootstrap/container.ts` — wires `DisabledAdProvider` and `WebAdAvailabilityService` into `AppServices`.
- `src/presentation/context/PremiumContext.tsx` — ad-block checks, consent setter, and entitlement-derived `experience.shouldShowAds`.
- `src/infrastructure/premium/localPremiumStore.ts` — persists tri-state ad consent locally.

The five configured placement IDs are:

| Placement ID | UI location | Reserved height |
|---|---|---:|
| `dashboard_footer` | Dashboard footer | 90 px |
| `analytics_sidebar` | Analytics view | 96 px |
| `challenges_banner` | Challenges view | 90 px |
| `leaderboard_banner` | Leaderboard view | 90 px |
| `community_feed_banner` | Community feed | 90 px |

## 2. Configuration variables actually consumed by source

Vite reads these as **build-time client variables**. `import.meta.env.*` values are inlined into the frontend bundle at build time; changing any `VITE_ADSENSE_*` value requires a **new frontend build and redeploy** of the static assets. They are not runtime server configuration.

| Variable | Required for activation | Validation in source | Notes |
|---|---|---|---|
| `VITE_ADSENSE_PUBLISHER_ID` | Yes | `^ca-pub-\d{10,20}$` | Used as the AdSense `data-ad-client` and in the script URL `?client=...`. |
| `VITE_ADSENSE_SLOT_DASHBOARD_FOOTER` | No | `^\d{6,16}$` | Slot for `dashboard_footer`. |
| `VITE_ADSENSE_SLOT_ANALYTICS_SIDEBAR` | No | `^\d{6,16}$` | Slot for `analytics_sidebar`. |
| `VITE_ADSENSE_SLOT_CHALLENGES_BANNER` | No | `^\d{6,16}$` | Slot for `challenges_banner`. |
| `VITE_ADSENSE_SLOT_LEADERBOARD_BANNER` | No | `^\d{6,16}$` | Slot for `leaderboard_banner`. |
| `VITE_ADSENSE_SLOT_COMMUNITY_FEED_BANNER` | No | `^\d{6,16}$` | Slot for `community_feed_banner`. |
| `VITE_ADSENSE_TEST_MODE` | No | Exact string `true` or `false` | Read by `readAdSenseEnvConfig()` and documented in `.env.example` (default `false`). When `true`, rendered slots receive `data-adtest="on"`; `strict-deploy` config checks reject `true`. |

There is **no source consumption** of `VITE_ADSENSE_ENABLED` or `VITE_ADSENSE_ADS_ENABLED`. Do not create or configure those names. There is no runtime `ADS_ENABLED=...` environment override.

### Feature-flag behavior

`src/infrastructure/ads/adConfig.ts` exports `ADS_ENABLED = APP_CONFIG.ads.enabled`. `src/config/appConfig.ts` currently sets `ads.enabled = false`. That is a **build-time source constant**, not an environment variable. Changing it requires a source edit, review, rebuild, and redeploy.

`ADS_ENABLED` is enforced at the UI, context, and availability-service boundaries. `AdSenseSlot` returns `null` and skips ad queue initialization when `services.ads.enabled` is false; `PremiumContext.recheckAds()` skips probing when `services.ads.enabled` is false, in Free Local-First Mode, or when paid entitlement is active; `WebAdAvailabilityService.probeAvailability()` validates config, consent, and online status without network activity and returns `disabled` (with zero script or network activity) when `APP_CONFIG.ads.enabled` is false. When advertising is enabled, rendering and probing still require the Free Premium experience, valid environment configuration, and explicit consent.

## 3. Configuration requirements before activation

1. **Google AdSense account, site verification, and `ads.txt`**
   - Create/use an approved Google AdSense account and add the production domain under **Sites**.
   - **Preferred verification method for Vossan AI:** use Google AdSense's **Meta tag** or **`ads.txt`** verification option rather than placing `<script async src="...adsbygoogle.js">` unconditionally in `index.html`.
   - When `VITE_ADSENSE_PUBLISHER_ID` is set at build time, `vite.config.ts` automatically injects `<meta name="google-adsense-account" content="<publisher-id>" />` into `dist/index.html` and emits `dist/ads.txt` (`google.com, pub-<digits>, DIRECT, f08c47fec0942fa0`). `vite.config.ts` also excludes `/ads.txt` from the PWA `navigateFallback` so `https://<host>/ads.txt` always serves the raw text file.
   - Because `<meta>` and `/ads.txt` execute zero JavaScript and trigger zero browser network requests, they preserve Free Local-First isolation, Paid Premium ad-free behavior, and consent-before-script enforcement even during site review.
   - Complete any AdSense-required policy reviews for the live site.

2. **Publisher ID**
   - Obtain the real publisher ID from Google AdSense.
   - Set `VITE_ADSENSE_PUBLISHER_ID` in Cloudflare Pages Production environment variables (and optionally in local gitignored `.env.production` for local production builds).
   - Invalid or missing values are ignored and resolve to `null`, so the system fails closed.
   - Publisher-only configuration (without slot IDs) passes `npm run ads:config:check` and `npm run build` with a warning so site verification can proceed before manual ad units are created; manual `AdSenseSlot` placements remain fail-closed until valid slot IDs are configured.

3. **Ad slots vs. Auto Ads**
   - **Auto Ads is not supported by the current runtime without additional changes.** `canLoadAdSense()` and `WebAdAvailabilityService.probeAvailability()` require at least one valid `VITE_ADSENSE_SLOT_*` ID before loading `adsbygoogle.js`, and `APP_CONFIG.ads.enabled` remains `false`. Furthermore, Auto Ads can inject ads outside the five reserved containers (including sensitive settings/privacy routes) and cannot be cleanly torn down on client-side SPA tier switches without a full page reload.
   - Keep **Auto Ads OFF** in Google AdSense.
   - After Google approves the site, create up to five manual Display Ad units in AdSense and set the corresponding `VITE_ADSENSE_SLOT_*` variables with the real numeric slot IDs.
   - Each invalid or missing slot ID is omitted from configuration. If no slots are valid, advertising does not load.

4. **Legal/consent review**
   - Advertising consent must be reviewed for the intended launch regions.
   - The product-level privacy policy and consent copy must describe Google AdSense, browser request metadata, ad interaction data, and consent withdrawal.
   - This runbook is not legal advice and does not claim compliance.

## 4. Consent behavior

Advertising consent is independent of premium entitlement and independent of third-party AI disclosure consent.

- Stored state is tri-state: `unknown`, `granted`, or `denied` (`PremiumLocalState.adConsentState`).
- Default is `unknown`; `unknown` and `denied` both block advertising.
- Enabling Premium Mode never grants ad consent.
- `PremiumService.setAdConsentGranted(true)` writes `granted`, a timestamp, and `adConsentGranted: true`.
- `PremiumService.setAdConsentGranted(false)` writes `denied` and `adConsentGranted: false`.
- The script loader `ensureAdSenseScriptLoaded()` returns `failed` without touching `document` unless `consentGranted === true`.
- `WebAdAvailabilityService.probeAvailability()` returns `consent_unavailable` before network probing when consent is not granted.
- Consent persists in `localStorage` under `meridian_premium_state_v1` and is synchronized across tabs through existing `BroadcastChannel`/`storage` listeners.

To withdraw advertising consent in the product, use the Profile privacy controls or the “Allow sponsored ads (optional)” toggle in Premium settings. Future advertising activity is blocked; already-sent requests cannot be recalled.

## 5. Product isolation

| Profile | Advertising | Premium features | Source behavior |
|---|---|---|---|
| Free Local-First | Never | No | `experience.shouldShowAds === false`; `AdSenseSlot` returns `null`. |
| Free Premium | Only with valid configuration and explicit consent | Yes | `shouldShowAds` is true when Premium Mode is active and no verified paid entitlement exists; slot/component checks still require consent and config. |
| Paid Premium | Never | Yes | Verified `hasPremiumEntitlement` makes `shouldShowAds === false`; `AdSenseSlot` returns `null`. |

Advertising eligibility and paid entitlement are independent. `hasPremiumEntitlement` is not used to grant ads; it only suppresses ads for paid users.

## 6. Ad loading failures and AdBlock behavior

- `canLoadAdSense()` requires `consentGranted === true`, a valid publisher ID, and at least one valid slot.
- `ensureAdSenseScriptLoaded()` injects the official script from `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=<publisher>` with `data-meridian-adsense="true"`.
- A module-level `cachedScriptPromise` prevents duplicate script injection during one page lifetime.
- Script `onerror` clears the cache and resolves `failed`; the app continues to function.
- Ad-block classification requires corroborating evidence. Missing config, missing consent, offline state, no-fill, and generic script failures are not reported as ad-blocker detection.
- When ad blocking is detected, `AdBlockPremiumGate` can restrict Leaderboard/Community with guidance, but core profile, data, export, deletion, and privacy controls remain accessible.
- The slot observes `data-ad-status`; `filled` becomes `loaded`, `unfilled` becomes `no_fill`.
- Reserved heights are applied to reduce layout shift; no fake ads or fabricated production impressions are generated.

## 6a. Content Security Policy requirements

The app CSP is defined in both `src/server/security/securityHeaders.ts` and `public/_headers`; both must stay synchronized. The only external origin added for the current AdSense integration is `https://pagead2.googlesyndication.com`:

| Directive | Origin | Justification |
|---|---|---|
| `script-src` | `https://pagead2.googlesyndication.com` | The integration injects `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js`. Google's AdSense CSP guidance documents this official script origin and recommends strict/nonce-based CSP where feasible. |
| `frame-src` | `https://pagead2.googlesyndication.com` | AdSense may host the delivered creative or supporting frame on this origin. No `googleads.g.doubleclick.net` origin is added because the current implementation and authoritative evidence do not establish that it is required. |
| `connect-src` | `https://pagead2.googlesyndication.com` | The runtime probe fetches the script URL from this origin; the official script may also make same-origin ad requests. |

No AdSense origin is added to `img-src`, `style-src`, or `font-src` because the current `<ins class="adsbygoogle">` integration does not establish a need for those resource types. No wildcards, `unsafe-eval`, or weakened existing directives are introduced. The API CSP remains `default-src 'none'; frame-ancestors 'none'`. `Referrer-Policy: strict-origin-when-cross-origin` remains in place; no user identifier or application content is appended to ad URLs by this integration.

The exact origins used by provider-delivered creatives can change. Before live activation, inspect network evidence on the exact candidate build and add another origin only when it is observed and justified; do not broaden the CSP preemptively.

## 7. How to disable advertising immediately

There are three levels:

1. **User level:** Withdraw ad consent in Profile/Privacy. Future script/network activity is blocked on that device.
2. **Build configuration level:** Leave/clear all `VITE_ADSENSE_*` values. Invalid or missing publisher/slot IDs fail closed and require a frontend rebuild/redeploy to change.
3. **Source kill switch:** Set `APP_CONFIG.ads.enabled` back to `false` in `src/config/appConfig.ts`, then rebuild and redeploy. This is the authoritative `ADS_ENABLED` flag.

Because Vite variables are build-time values, clearing them at runtime is not possible; a new build is required.

## 8. Manual verification checklist before any live activation

- Build the exact candidate frontend with the intended `VITE_ADSENSE_*` values.
- With Free Local-First active: verify no `adsbygoogle.js` request, no `<ins class="adsbygoogle">`, no ad network requests, no ad initialization, and no ad slots.
- With Free Premium active but consent `unknown`/`denied`: verify no script and no ad network requests; confirm the paused placeholder appears.
- With Free Premium active and consent `granted`: verify only eligible configured slots render with the real publisher ID and slot IDs.
- With Paid Premium active: verify no script, no ad slots, no ad network requests, and no ad initialization.
- Withdraw consent and reload: verify advertising resources do not load afterward.
- Switch profiles/routes and revisit pages: verify only one AdSense script is injected.
- Invalid publisher ID, invalid slot ID, offline state, script failure, and no-fill: verify the app remains usable and no endless retry loop appears.

Browser E2E (`node e2e/scenario-ads.mjs`) ran in Phase 5.5 under the default Chromium sandbox (Chromium `159.0.8154.6`, no escalation, no `--no-sandbox`) and passed 32/32 assertions against the production `dist/` build with `APP_CONFIG.ads.enabled = false`. That run verified kill-switch suppression across all five routes, desktop and mobile route stability, Free Local-First isolation, consent withdrawal persistence across reload, Free-to-Paid entitlement transition, and zero Google ad requests. Because `APP_CONFIG.ads.enabled` remains `false`, active rendered ad slots and live fill/no-fill visuals are **not browser-verified** and must be re-verified on an authorized activation candidate build.
