# Vossan AI — Premium Multi-Device Sync & E2EE Architecture

> **Status**: L0 Domain Contracts (`src/domain/syncContracts.ts`, `src/domain/entitlements.ts`), Cloudflare D1 schema (`migrations/0001_premium_initial_schema.sql`, `migrations/0002_auth_recovery_and_verification.sql`), `UserSyncCoordinatorDO`, and `/api/auth/*`, `/api/sync/*`, `/api/leaderboard`, and `/api/community/*` routes are **implemented and live in Production under the Free Premium (ad-supported) model** (`PREVIEW_PREMIUM_FREE_FOR_ALL=true`). **Paid Premium** (`hasPremiumEntitlement=true`) is designed to suppress advertisements independently of core Free Premium access; payment billing, transactional email delivery, Google AdSense credentials, and Cloud API Key Vault remain future integrations.

## 1. Product Model & Independent Capability Boundaries

| Capability | Free Local-First (Default) | Free Premium (Ad-Supported) | Paid Premium (Future Ad-Free) |
|---|---|---|---|
| Primary Store | IndexedDB (Dexie) | IndexedDB (Dexie) | IndexedDB (Dexie) |
| Multi-Device Sync, Leaderboard, Community | Off (0 Worker calls) | **Free access** (Sync remains explicit opt-in) | **Included** (Sync remains explicit opt-in) |
| Advertising | **None** | **Ad placeholders + AdBlock detection** (AdSense later) | **Ad-free** (`!hasPremiumEntitlement` suppresses ads) |
| Cloud API Key Vault | Unavailable | Future opt-in | Future opt-in |
| Sensitive Entities (`reflection`, `coach_conversation`) | Local only | **Explicit opt-in + E2EE mandatory** | **Explicit opt-in + E2EE mandatory** |

---

## 2. Client-Side Encryption Design (E2EE)

### 2.1 Tradeoff Analysis: Server-Side Encryption vs. End-to-End Encryption

| Dimension | Option A: Server-Side Encryption (Server Can Decrypt) | Option B: Client-Side E2EE (Selected for Vossan AI Sync) |
|---|---|---|
| Privacy Guarantee | Protects against raw disk leak only; server/operator/compromised Worker can read plaintext | **Ciphertext-only on server**: Vossan AI Workers and D1 cannot read encrypted entity payloads |
| Account Recovery | Easy password reset | **Requires enrolled device or user-held Recovery Key**; lost recovery material means permanent loss of encrypted cloud data |
| Server-Side Search / Indexing | Possible | Not possible on encrypted payloads (not needed: Vossan AI searches locally in IndexedDB!) |
| Suitability for Reflections & Coach History | Unacceptable for intimate journals | **Mandatory** — zero plaintext reflections, Coach conversations, or Cloud API keys in D1 |

**Honest Zero-Knowledge Scope**: Vossan AI's selected E2EE design provides **zero-knowledge confidentiality for encrypted entity payloads and Cloud Vault keys**, while **structural sync metadata remains visible to the server** (`accountIdHash`, `deviceId`, `entityType`, `entityId`, `version`, `serverSeq`, `syncEpoch`, `updatedAtMs`, `deletedAtMs`, payload byte size) to enforce routing, pagination, quotas, tombstones, and optimistic concurrency. We do **not** claim metadata zero-knowledge.

### 2.2 Cryptographic Primitives & Key Hierarchy (Standard Web Crypto API Only)
- **Data Encryption**: **AES-256-GCM** (`crypto.subtle`), 96-bit random IV per mutation (never reused with the same key), 128-bit authentication tag, bound AAD: `v1:<accountIdHash>:<entityType>:<entityId>:<syncEpoch>`.
- **Key Hierarchy**:
  1. **Account Master Key (AMK)**: 256-bit CSPRNG key generated client-side on first enrollment.
  2. **Purpose Subkeys** via **HKDF-SHA256**:
     - `SyncDataKey = HKDF-SHA256(AMK, salt=accountIdHash, info="meridian-sync-data-v1:<keyVersion>")`
     - `CloudVaultKey = HKDF-SHA256(AMK, salt=accountIdHash, info="meridian-cloud-key-vault-v1:<keyVersion>")`
  3. **Device Keypair**: Non-extractable Web Crypto ECDH P-256 keypair stored in device IndexedDB.
  4. **Recovery Key**: 256-bit high-entropy recovery code displayed once to the user; derives a Recovery Wrapping Key via **PBKDF2-SHA256** (600,000 iterations, random 16-byte salt) to wrap AMK into a recovery blob stored in D1. The server **never** receives the Recovery Key.

### 2.3 Device Lifecycle & Recovery Scenarios (User-Facing Consequences)
- **New Device Joins**: Existing enrolled device verifies new device's public key fingerprint (QR/SAS) and uploads AMK wrapped to the new device's ECDH public key; OR user enters their Recovery Key locally to unwrap AMK.
- **One Device Lost**: User revokes the lost device from any remaining device. Its session is invalidated, `deviceId` is added to `revokedDeviceIds`, and AMK is rotated (`keyVersion + 1`) so future data is unreadable by the lost device.
- **All Devices Lost (Recovery Key Available)**: User signs in on a new device, enters Recovery Key locally to unwrap AMK, and pulls encrypted cloud data.
- **All Devices Lost AND Recovery Key Lost**: **Encrypted cloud data (including reflections, Coach history, and vaulted API keys) is permanently unrecoverable.** Vossan AI cannot decrypt or reset it. The user may trigger a **Sync Epoch Reset** (`syncEpoch + 1`) to wipe unreadable cloud ciphertext and start fresh.
- **Device Revoked**: Immediate session revocation + `DEVICE_REVOKED` response instructing the client to discard its outbox and wipe synced local state.
- **Key Rotation**: Generates new `AMK_v(n+1)`, re-wraps for active non-revoked devices + Recovery Key, increments `keyVersion`, and re-encrypts new/updated records.

---

## 3. Sync Protocol Reliability (L0 Contracts in `src/domain/syncContracts.ts`)

### 3.1 Sync Epoch (`syncEpoch`) & Tombstone Expiration
- Every account tracks a monotonically increasing `currentSyncEpoch`; every device cursor and mutation carries `syncEpoch`.
- **Stale Epoch Rejection**: Mutations or pulls with `deviceSyncEpoch !== currentSyncEpoch` are rejected with `STALE_SYNC_EPOCH`, forcing outbox discard and clean full re-sync.
- **Tombstone Retention (90 Days)**: Deletions emit `op: 'delete', tombstone: true` and persist `deletedAtMs` in D1 for 90 days (`tombstoneRetentionDays = 90`), after which background GC purges expired tombstones.
- **Offline Device Expiration**: Any device returning after > 90 days (`TOMBSTONE_WINDOW_EXPIRED`) must discard its stale outbox and perform a clean full re-sync so deleted cloud records can **never** be resurrected.
- **Anti-Resurrection**: `evaluateSyncConflict` enforces that a stale `upsert` (`baseVersion < server.version`) against a tombstoned server record (`deletedAtMs !== undefined`) is always rejected (`tombstone_prevents_resurrection`).

### 3.2 D1 / `UserSyncCoordinatorDO` Partial-Failure Recovery Protocol
Because D1 and `UserSyncCoordinatorDO` do not share one atomic distributed transaction:
1. **Sequence Allocation & Reservation**: `UserSyncCoordinatorDO` validates `syncEpoch`, device status, and `mutationId` idempotency, allocates `allocatedSeq`, and records `phase: 'allocated'` in DO memory/state.
2. **D1 Atomic Commit**: Worker writes the entity row + `applied_mutations(mutation_id, allocated_seq)` inside one D1 batch transaction.
3. **Commit Confirmation**: Worker confirms `phase: 'confirmed'` to `UserSyncCoordinatorDO`.
4. **Recovery Rules (`evaluatePartialFailureRecovery`)**:
   - **D1 fails after sequence allocation**: `mutationId` is absent from D1 -> DO marks `allocatedSeq` as `rolled_back_gap` (harmless sequence gap) and client retries with the same `mutationId`.
   - **DO crashes before D1 commit**: Nothing in D1; client retries safely and receives a fresh sequence.
   - **DO crashes after D1 commit**: On restart, DO recovers `MAX(server_seq)` from D1; duplicate client retry matches `mutationId` in D1 and confirms idempotently (`confirm_existing_d1_commit`) with zero duplicate writes.
5. **Safe Pull High-Watermark (`computeSafePullHighWatermark`)**: Clients can only observe committed records `<= min(maxCommittedSeq, minInFlightSeq - 1)`. A client **never** advances its cursor past an uncommitted in-flight mutation.

### 3.3 Stable Snapshot Pagination (`paginateSyncRecordsStable`)
- Multi-page pulls freeze `snapshotHighWatermarkSeq` on page 1 and filter `afterServerSeq < serverSeq <= snapshotHighWatermarkSeq` ordered by `serverSeq ASC`.
- Concurrent writes arriving mid-pagination receive `serverSeq > snapshotHighWatermarkSeq`, guaranteeing **zero skipped or duplicated records** across interrupted or multi-page pulls.

### 3.4 Deterministic Per-Entity Conflict Resolution (`ENTITY_CONFLICT_POLICIES`)
- Primary check is `incoming.baseVersion === server.version` (never relies solely on unverified client wall-clock time).
- **Prose / High-Value Entities** (`reflection`, `coach_conversation`, `goal`): `manual_merge_required` — preserves both versions for user resolution.
- **XP Ledger** (`xp_ledger_entry`): `append_only_idempotent` — immutable once committed (keyed by deterministic `idempotencyKey`); never syncs raw mutable `profile.xp`.
- **Structured Entities** (`task`, `habit`, `habit_log`, `milestone`, `calendar_event`, `preferences`, `focus_settings`): deterministic `server_wins` on version conflict (client rebases and retries cleanly).

### 3.5 Complete Account Deletion & Old-Device Isolation Workflow
1. Mark account `status = 'deletion_pending'` and increment `currentSyncEpoch` immediately.
2. Revoke all active sessions and add all registered `deviceId`s to `revokedDeviceIds`.
3. Reject all incoming pushes/pulls/outbox mutations with `ACCOUNT_DELETED`.
4. Hard-delete D1 sync records, tombstones, `cloud_api_keys` ciphertext, and `applied_mutations` idempotency rows; execute `UserSyncCoordinatorDO.storage.deleteAll()`.
5. Transition account to `status = 'deleted'` and return a verifiable `AccountDeletionReceipt` (including backup purge schedule, e.g., <= 30 days for point-in-time D1 recovery snapshots).
6. Any offline device that reconnects later receives `ACCOUNT_DELETED`, discards its outbox, wipes synced local state, and **cannot** recreate the deleted account.

---

## 4. Transactional Email Delivery Configuration (Operator-Only Boundary)

Window 3 defines `EmailDeliveryProviderPort` (`src/server/cloudflare/authService.ts`) for email verification (`/api/auth/verify-email/request`, `/api/auth/verify-email/confirm`) and password recovery (`/api/auth/recovery/request`, `/api/auth/recovery/confirm`).

- **Default State**: `emailProvider` is unconfigured (`configured: false`). Requests return `503 EMAIL_DELIVERY_NOT_CONFIGURED` so the UI honestly displays an unavailable state without fabricating delivery.
- **Operator Setup (When Ready)**:
  1. Implement `EmailDeliveryProviderPort` server-side in the Cloudflare Worker (`sendVerificationEmail` and `sendPasswordRecoveryEmail`) targeting a transactional email provider (e.g., Resend, Postmark, SES, or MailChannels).
  2. Configure provider API credentials exclusively as Cloudflare Worker secrets (`wrangler secret put ... --config wrangler.worker.jsonc --env production`) — **never** expose email provider credentials in `VITE_*` browser variables or client bundles.
  3. Inject the configured `emailProvider` into `handlePremiumApiRoute` / Worker request context.
  4. Verify SPF/DKIM/DMARC records for the sending domain before enabling in Production.
