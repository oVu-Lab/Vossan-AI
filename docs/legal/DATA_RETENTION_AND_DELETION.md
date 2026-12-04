# Data Retention & Deletion

> **DRAFT — LEGAL REVIEW REQUIRED.** Retention periods marked “proposed” require legal/business approval.

## Retention matrix

| Storage | Data category | Purpose | Retention rule | Deletion mechanism | Verification |
|---|---|---|---|---|---|
| Browser IndexedDB (`MeridianLocalDB`) | Workspace, AI history, XP, settings, local sync/E2EE state | Local app operation | Until user clears/resets or browser storage is cleared | Data Management reset; per-record delete | Implemented; tested in data portability/UI tests |
| Browser `localStorage` | Legal acceptance history (`vossan_legal_consent_v1`), PWA install dismissal (`vossan_pwa_install_dismissed_at_v1`), Premium/ad consent, UI sound, BYOK AI config, provider-specific eligibility mirror (`vossan_eligibility_v1`) | Preferences, consent evidence, cross-tab provider eligibility sync, and local AI routing | Until the relevant field/key is updated, or until browser site data is cleared | Browser site-data clear. Individual controls update or remove specific fields/keys; the Data Management reset flow clears IndexedDB only and does not delete `localStorage`. | Implemented; source-verified |
| Browser Cache Storage | Fonts and PWA assets | Offline/performance | Workbox cache expiration (fonts 365 days; build assets per cache policy) | Browser cache clear / app reset | Configured in `vite.config.ts` |
| D1 `users` | Account identity, password hash/salt, status, entitlement; legacy `eligibility_json` column may remain dormant for schema compatibility and is not populated by current onboarding (no DOB) | Account/auth | Active account; after deletion, identifying fields replaced and row retained as non-identifying tombstone | Account deletion flow | Implemented; tested |
| D1 `user_sessions` | Session hashes, device label, user-agent, IP hash | Auth/security | Expiry + revocation; rows deleted on account deletion | Expiry/revocation; account deletion | Implemented |
| D1 `devices` | Device id/label/platform/key fingerprint | Device security/sync | Active; revoked tombstone retained after deletion | Revocation; account deletion scrubs identifiers | Implemented; tested |
| D1 `sync_records`, `applied_mutations`, `sync_cursors`, `sync_metadata`, `expired_mutation_tombstones` | Sync ciphertext/metadata, idempotency, tombstones, cursors | Sync integrity | 90-day tombstone/idempotency windows where applicable; hard-deleted on account deletion | GC jobs + account deletion | Implemented; tested |
| D1 `xp_ledger_entries`, `day_session_records` | Verified XP/leaderboard data | Leaderboard/integrity | Active account; hard-deleted on account deletion | Account deletion | Implemented |
| D1 `premium_entitlements`, `entitlement_events` | Entitlement/payment metadata | Entitlement | Active account; hard-deleted on account deletion | Account deletion | Implemented |
| D1 `e2ee_*` tables | Public keys, wrapped keys, recovery blobs, key metadata | E2EE sync | Active account; deleted on account deletion | Account deletion | Implemented; tested |
| D1 `community_*` | Posts, comments, reports, public profile metadata | Community | Active until deleted/moderated; hard-deleted on account deletion | User/moderation/account deletion | Implemented |
| D1 `auth_action_tokens`, `auth_rate_limits` | Verification/recovery tokens, rate limits | Auth/security | Tokens 30 minutes; rate limits 1 hour | Expiry/GC | Implemented; tested |
| D1 `account_lifecycle_events` | Security/deletion audit events | Audit/security | **Proposed 90 days** (`ACCOUNT_LIFECYCLE_RETENTION_MS`), bounded batch cleanup | `pruneExpiredAccountLifecycleEvents` | Implemented; tested |
| D1 `account_deletion_receipts` / deleted `users` tombstone | Idempotent deletion evidence / non-identifying account tombstone | Deletion proof and retry safety | **Proposed 365 days** (`DELETED_ACCOUNT_TOMBSTONE_RETENTION_MS`), then bounded cleanup | `pruneDeletedAccountTombstones` | Implemented; period pending |
| Durable Objects | Session/quota/sync coordination state | Runtime coordination | Session/quota TTL; sync wipe on deletion | TTL/alarm; `/sync/wipe` | Implemented |
| R2 quota objects | Quota/state metadata | AI proxy/quota | TTL/expiry/alarm cleanup | Alarm/GC | Implemented; deployment NOT VERIFIED |
| Cloudflare D1 backups | Platform recovery copies | Disaster recovery | Cloudflare-controlled recovery window | External platform expiry; no app purge verification | **NOT VERIFIED** |

## Account deletion states

The deletion receipt distinguishes:

- **Revocation completed** — sessions/devices revoked and sync epoch invalidated.
- **User data deletion requested** — authenticated request timestamp.
- **Physical D1 deletion completed** — set only after the synchronous D1 hard-delete batch succeeds.
- **Backup/delayed cleanup pending** — Cloudflare point-in-time recovery may retain residual data.
- **Local workspace preserved** — local IndexedDB data is not erased by cloud account deletion.

A receipt never asserts that Cloudflare backups were physically purged.

## Local reset

Data Management can clear AI chat history or reset all local IndexedDB data. Local reset does not delete a cloud account, and it does not clear `localStorage`, `sessionStorage`, or cookies; cloud account deletion does not erase local workspace data.
