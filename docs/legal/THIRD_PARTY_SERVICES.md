# Third-Party Services & Subprocessors

> **DRAFT — LEGAL REVIEW REQUIRED.** Verify current provider terms, data locations, retention, and transfer mechanisms before publication.

| Provider / service | Role | Data that may be received | When | Current status |
|---|---|---|---|---|
| Google Gemini (`generativelanguage.googleapis.com`) | AI inference | Prompt/messages, enabled workspace context, images, model/settings, API key header | User confirms Gemini’s independent 18+ and regional terms and grants disclosure consent | Implemented with Gemini-specific 18+ gate; Vossan does not verify Google account age (see `ELIGIBILITY_AND_PROVIDER_POLICY.md`) |
| Custom OpenAI-compatible provider | AI inference | Prompt/messages, images, configured model, `Authorization` header | User configures custom endpoint, submits local declaration, and grants disclosure consent | Implemented direct path. Declaration alone is insufficient; unknown/unverified providers fail closed until operator verification (independent of Gemini’s 18+ rule) |
| Vossan AI Cloudflare Worker / Express proxy | Application backend / optional AI proxy | Auth data, sync envelopes, device/session metadata, prompts on explicit proxy path | Premium/account/sync or explicit proxy | Implemented in source + Worker config; deployment NOT VERIFIED |
| Cloudflare D1 | Database | Account, session/device metadata, sync ciphertext/metadata, XP/community records, audit/receipts | Premium/account/sync use | Configured in `wrangler.worker.jsonc`; deployment NOT VERIFIED |
| Cloudflare Durable Objects | Coordination | Session/quota/sync coordination state, encrypted key envelopes | Premium/account/sync/AI proxy use | Configured; deployment NOT VERIFIED |
| Cloudflare R2 | Object storage | Quota/state objects as applicable | Cloud AI proxy/quota use | Code path exists; deployment NOT VERIFIED |
| Cloudflare Turnstile | Anti-bot verification | Challenge traffic, site key, browser/network signals, token | Premium auth flows when enabled | Implemented; `TURNSTILE_ENABLED` is `true` in the production Worker config (`wrangler.worker.jsonc`) but `TURNSTILE_SECRET_KEY` / `VITE_TURNSTILE_SITE_KEY` values are not verifiable from source, and runtime browser traffic on a protected flow is **NOT VERIFIED**. Verification fails closed: an empty secret returns `not_configured` and the request is rejected (`src/server/security/turnstile.ts:72`, `src/server/cloudflare/worker.ts:456-481`), so no Turnstile challenge can succeed until the credentials are set. |
| Google Fonts | Font delivery | IP address, user-agent, request metadata | Every page load | Implemented |
| Transactional email provider (unspecified) | Email delivery | Recipient email, verification/recovery token/link | Email verification/recovery when configured | Port only; no provider bound by default |
| Stripe | Payment processing / subscription billing | Email, Stripe customer/subscription identifiers, Checkout session and payment status metadata | Only when the operator configures Premium billing and the user starts checkout or opens the billing portal | Code paths implemented (`billingService.ts`, `premiumRoutes.ts`); live billing NOT VERIFIED |
| Google AdSense | Advertising | Would receive ad request/browser metadata and ad interaction data if live ads were enabled | Only if real ad units are published, the visitor has granted advertising consent, and the site is in signed-in Free Premium Preview mode | **Integration enabled, no ad units published.** Production Wrangler configs set the build-time publisher ID `ca-pub-7845634971708717` for `ads.txt` and `<meta name="google-adsense-account">` verification, but no `VITE_ADSENSE_SLOT_*` IDs are configured. With `APP_CONFIG.ads.enabled = true`, the availability probe fails closed with `config_missing` before script or network work, and no `adsbygoogle.js` or advertising request is initiated. Enabling the integration is for Google's site verification/review only; whether advertisements are served is also controlled by the advertising toggle on the guardian's own AdSense account, which Vossan does not access or change. |

## Notes

- No analytics, behavioral tracking, or live advertising SDK was found in the current client source.
- Google Fonts and Turnstile receive normal browser request metadata even when no account is used.
- Provider terms and data-processing agreements are external and must be reviewed separately. Vossan does not apply one provider’s minimum-age rule to another provider or to the local workspace.
