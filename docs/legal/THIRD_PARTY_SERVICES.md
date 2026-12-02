# Third-Party Services & Subprocessors

> **DRAFT — LEGAL REVIEW REQUIRED.** Verify current provider terms, data locations, retention, and transfer mechanisms before publication.

| Provider / service | Role | Data that may be received | When | Current status |
|---|---|---|---|---|
| Google Gemini (`generativelanguage.googleapis.com`) | AI inference | Prompt/messages, enabled workspace context, images, model/settings, API key header | Only if provider eligibility clearance is granted + user disclosure consent | **Restricted by default** (`requires_operator_review` — Gemini API Additional Terms prohibit API clients accessible to under-18s; see `ELIGIBILITY_AND_PROVIDER_POLICY.md`) |
| Custom OpenAI-compatible provider | AI inference | Prompt/messages, images, configured model, `Authorization` header | User configures custom endpoint, submits local eligibility declaration (`verifiedByVossan: false`), and grants disclosure consent | Implemented direct path (independent of Gemini 18+ restriction) |
| Vossan AI Cloudflare Worker / Express proxy | Application backend / optional AI proxy | Auth data, sync envelopes, device/session metadata, prompts on explicit proxy path | Premium/account/sync or explicit proxy | Implemented in source + Worker config; deployment NOT VERIFIED |
| Cloudflare D1 | Database | Account, session/device metadata, sync ciphertext/metadata, XP/community records, audit/receipts | Premium/account/sync use | Configured in `wrangler.worker.jsonc`; deployment NOT VERIFIED |
| Cloudflare Durable Objects | Coordination | Session/quota/sync coordination state, encrypted key envelopes | Premium/account/sync/AI proxy use | Configured; deployment NOT VERIFIED |
| Cloudflare R2 | Object storage | Quota/state objects as applicable | Cloud AI proxy/quota use | Code path exists; deployment NOT VERIFIED |
| Cloudflare Turnstile | Anti-bot verification | Challenge traffic, site key, browser/network signals, token | Premium auth flows when enabled | Implemented; production enabled in config |
| Google Fonts | Font delivery | IP address, user-agent, request metadata | Every page load | Implemented |
| Transactional email provider (unspecified) | Email delivery | Recipient email, verification/recovery token/link | Email verification/recovery when configured | Port only; no provider bound by default |
| Google AdSense | Advertising | Would receive ad request/browser metadata and ad interaction data | Only if live ads enabled and consent granted | **DISABLED** (`APP_CONFIG.ads.enabled = false`; no slot IDs committed; publisher ID `ca-pub-7845634971708717` committed for build-time `ads.txt` and meta verification only) |

## Notes

- No analytics, behavioral tracking, or live advertising SDK was found in the current client source.
- Google Fonts and Turnstile receive normal browser request metadata even when no account is used.
- Provider terms and data-processing agreements are external and must be reviewed separately.
