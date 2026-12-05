# Cookies & Browser Storage

> **DRAFT — LEGAL REVIEW REQUIRED.**

## Cookies

| Cookie | Set by | Purpose | Attributes | Essential? |
|---|---|---|---|---|
| `meridian_auth_sid` | Vossan AI Cloudflare Worker | Premium account session | `HttpOnly`, `Secure` on HTTPS, `SameSite=Lax`, path `/`, max-age per session | Yes, for account features |
| `meridian_ai_sid` | Vossan AI Express server proxy | Server-side AI credential session | `HttpOnly`, `Path=/api/ai`, 24h max-age; `Secure`/`SameSite=None`/`Partitioned` on HTTPS | Yes, only for server-proxy AI path |

| Google AdSense cookies (e.g., `__gads`, `__gpi`, `IDE` when active) | Google (`pagead2.googlesyndication.com`) | Frequency capping, aggregated ad reporting, and fraud/abuse prevention for **Non-Personalized Ads** (`requestNonPersonalizedAds = 1`) | Third-party, managed by Google; only loaded in **Free Premium (Ad-Supported)** mode after explicit user opt-in and active slot configuration | No (opt-in for Free Premium only) |

No advertising or analytics cookies are set in **Free Local-First Mode** or **Paid Premium (Ad-Free) Mode**.

## localStorage

| Key | Data | Purpose | Retention | Essential? |
|---|---|---|---|---|
| `vossan_legal_consent_v1` | Sanitized legal policy acceptance history and version metadata (policy id/version, material revision, acceptance type, timestamp, and updated-at marker) | Records Terms acceptance and other legal policy acknowledgements locally and synchronizes them across tabs (`BroadcastChannel` + `storage` events) | Persists in `localStorage` across reloads until browser site data is cleared. The current store writes updated state and has no in-app key-specific delete control. | Functional / consent evidence |
| `meridian_premium_state_v1` | Premium mode, tri-state ad consent + timestamp, sync toggles, device identity, sync cursors/epoch | Premium preferences and local sync metadata | Rewritten as preferences change; the current code never deletes this key, so it persists until browser site data is cleared. Turning Premium Mode off, or signing out, only updates or resets fields within it. | Functional |
| `vossan_eligibility_v1` | Provider-specific AI eligibility declarations (for example, Gemini 18+ confirmation and custom-provider terms review) and a mirror of third-party AI disclosure consent records (providerKey::purpose, consentedAt, disclosureVersion) written by the same cross-tab sync channel, policy version, and timestamp. No DOB or global country/age band. | Cross-tab local-only provider eligibility sync (`BroadcastChannel` + `localStorage`) | Rewritten whenever a declaration or consent record is saved. “Clear Provider Declarations” rewrites the declarations map as empty while leaving saved disclosure consent records untouched; withdrawing AI consent rewrites the consent map. Persists until then, or until browser site data is cleared. The current store writes updated state and has no in-app key-specific delete control. | Essential / Functional |
| `vossan_pwa_install_dismissed_at_v1` | A single unix-millisecond timestamp string for the most recent PWA install-prompt dismissal or declined native install | Suppresses repeated install promotion during the cooldown and across reloads | Rewritten on each dismissal/declined install; on accepted install the controller removes the key, or writes `'0'` when `removeItem` is unavailable. Otherwise it remains until browser site data is cleared. | Functional |
| `meridian_ui_sound_enabled` | `'true'`/`'false'` | UI sound preference | Rewritten by the in-app sound toggle and never deleted by application code; persists until browser site data is cleared. Defaults to off (absent or not `'true'`). | Optional |
| `meridian.local.ai.config.v1` | Selected provider, custom base URL/model, discovered models, and any BYOK API keys you chose to store | Direct (BYOK) AI configuration | Rewritten whenever AI setup changes. The in-app "remove key" control deletes only the provider key field (`geminiApiKey`/`customApiKey`) and keeps the remaining configuration; the key itself is never deleted by application code, so it persists until browser site data is cleared. | Functional for BYOK AI |
| `meridian_premium_outbox_v1`, `meridian_premium_conflicts_v1`, `meridian_premium_entity_sync_state_v1`, `meridian_e2ee_sync_key_v1` | Legacy Premium sync outbox, conflict queue, entity versions, and client-side sync key material | Premium multi-device sync | Written only when optional Premium sync is used; deleted on sign-out / account-deletion cleanup (`clearCloudSyncMetadata`). Otherwise persists until browser site data is cleared. | Functional for optional sync |

## sessionStorage

| Key | Data | Purpose | Retention |
|---|---|---|---|
| `meridian.chunk.reload.guard.v1` | Route key + timestamp | Prevents reload loops after stale deployments | Treated as stale after a 15-second window; removed when the guarded reload succeeds, or remains until the browser tab/session storage is cleared |

## IndexedDB

`MeridianLocalDB` contains workspace records, AI conversations/messages, XP/day sessions, settings, provider-specific AI eligibility declarations in preferences, AI routing/quota metadata, sync outbox/versions/conflicts/cursors/device identity, and E2EE device key records. It is local-first and remains until the user resets/clears it or the browser evicts storage.

## Cache Storage / Service Worker

- Workbox precache for app assets.
- `google-fonts-cache` and `gstatic-fonts-cache` for Google Fonts (max 10 entries, 365-day max age).
- `/api/*` is excluded from navigation fallback and API responses are `no-store`.

## Consent analysis

Essential storage supports local app operation, security, and account sessions. Optional storage covers sound preference and AI configuration. Third-party font requests occur on page load; whether ePrivacy/consent rules require a banner depends on jurisdiction, provider configuration, and legal characterization. **Do not add a banner solely because browser storage exists; obtain legal review based on actual deployed behavior.**
