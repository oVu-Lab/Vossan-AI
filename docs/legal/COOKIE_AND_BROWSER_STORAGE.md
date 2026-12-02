# Cookies & Browser Storage

> **DRAFT — LEGAL REVIEW REQUIRED.**

## Cookies

| Cookie | Set by | Purpose | Attributes | Essential? |
|---|---|---|---|---|
| `meridian_auth_sid` | Vossan AI Cloudflare Worker | Premium account session | `HttpOnly`, `Secure` on HTTPS, `SameSite=Lax`, path `/`, max-age per session | Yes, for account features |
| `meridian_ai_sid` | Vossan AI Express server proxy | Server-side AI credential session | `HttpOnly`, `Path=/api/ai`, 24h max-age; `Secure`/`SameSite=None`/`Partitioned` on HTTPS | Yes, only for server-proxy AI path |

No advertising or analytics cookies are set by current client source.

## localStorage

| Key | Data | Purpose | Retention | Essential? |
|---|---|---|---|---|
| `meridian_premium_state_v1` | Premium mode, tri-state ad consent + timestamp, sync toggles, device identity | Premium preferences | Until reset/cleared | Functional |
| `vossan_eligibility_v1` | Provider-specific AI eligibility declarations only (for example, Gemini 18+ confirmation and custom-provider terms review), policy version, and timestamp. No DOB or global country/age band. | Cross-tab local-only provider eligibility sync (`BroadcastChannel` + `localStorage`) | Until reset/cleared | Essential / Functional |
| `meridian_ui_sound_enabled` | `'true'`/`'false'` | UI sound preference | Until cleared | Optional |
| Direct provider AI config key (implementation constant) | Provider, custom base URL/model, BYOK keys | Direct AI configuration | Until key deletion/reset | Functional for BYOK AI |

## sessionStorage

| Key | Data | Purpose | Retention |
|---|---|---|---|
| Chunk reload guard key (implementation constant) | Route key + timestamp | Prevents reload loops after stale deployments | 15-second window; removed on success |

## IndexedDB

`MeridianLocalDB` contains workspace records, AI conversations/messages, XP/day sessions, settings, provider-specific AI eligibility declarations in preferences, AI routing/quota metadata, sync outbox/versions/conflicts/cursors/device identity, and E2EE device key records. It is local-first and remains until the user resets/clears it or the browser evicts storage.

## Cache Storage / Service Worker

- Workbox precache for app assets.
- `google-fonts-cache` and `gstatic-fonts-cache` for Google Fonts (max 10 entries, 365-day max age).
- `/api/*` is excluded from navigation fallback and API responses are `no-store`.

## Consent analysis

Essential storage supports local app operation, security, and account sessions. Optional storage covers sound preference and AI configuration. Third-party font requests occur on page load; whether ePrivacy/consent rules require a banner depends on jurisdiction, provider configuration, and legal characterization. **Do not add a banner solely because browser storage exists; obtain legal review based on actual deployed behavior.**
