-- Vossan AI — Window 3 Cross-Device E2EE Key Lifecycle, Auth Rate Limits & Privacy Deletion Receipts
-- Migration: 0005_window3_e2ee_and_account_hardening.sql
--
-- Strictly additive and backward-compatible (never drops or alters existing production rows):
-- 1. `e2ee_key_metadata`: Per-account E2EE key version, optimistic concurrency `state_version`,
--    `rotation_required` flag (set on device revocation), and one-way `recovery_verifier_hash`.
--    NEVER stores plaintext SyncDataKey, AMK, private keys, or Recovery Keys.
-- 2. `e2ee_device_keys`: Per-device ECDH P-256 public key JWK, SHA-256 fingerprint, and
--    enrollment authorization status (`pending_approval`, `authorized`, `revoked`).
-- 3. `e2ee_wrapped_keys`: AES-256-GCM wrapped key envelopes targeted to specific authorized devices.
-- 4. `e2ee_recovery_blobs`: PBKDF2-SHA256 + AES-256-GCM Recovery-Key-wrapped key bundles.
-- 5. `auth_rate_limits`: Lightweight D1 sliding-window rate limits for sensitive auth & recovery actions.
-- 6. `account_deletion_receipts`: Durable deletion receipts so DELETE /api/account is retryable & idempotent.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS e2ee_key_metadata (
  user_id TEXT PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
  account_id_hash TEXT NOT NULL UNIQUE,
  current_key_version INTEGER NOT NULL DEFAULT 1 CHECK (current_key_version >= 1),
  current_key_id TEXT NOT NULL,
  state_version INTEGER NOT NULL DEFAULT 1 CHECK (state_version >= 1),
  rotation_required INTEGER NOT NULL DEFAULT 0 CHECK (rotation_required IN (0, 1)),
  recovery_verifier_hash TEXT NOT NULL,
  last_rotation_idempotency_key TEXT,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS e2ee_device_keys (
  user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  device_id TEXT NOT NULL,
  public_key_jwk TEXT NOT NULL,
  public_key_fingerprint TEXT NOT NULL,
  enrollment_status TEXT NOT NULL CHECK (enrollment_status IN ('pending_approval', 'authorized', 'revoked')),
  authorized_by_device_id TEXT,
  authorized_at_ms INTEGER,
  revoked_at_ms INTEGER,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  PRIMARY KEY (user_id, device_id)
);

CREATE INDEX IF NOT EXISTS idx_e2ee_device_keys_status
  ON e2ee_device_keys (user_id, enrollment_status);

CREATE TABLE IF NOT EXISTS e2ee_wrapped_keys (
  user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  device_id TEXT NOT NULL,
  key_version INTEGER NOT NULL CHECK (key_version >= 1),
  key_id TEXT NOT NULL,
  wrapped_key_json TEXT NOT NULL,
  wrapped_by_device_id TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL,
  PRIMARY KEY (user_id, device_id, key_version)
);

CREATE INDEX IF NOT EXISTS idx_e2ee_wrapped_keys_user_device
  ON e2ee_wrapped_keys (user_id, device_id, key_version DESC);

CREATE TABLE IF NOT EXISTS e2ee_recovery_blobs (
  user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  key_version INTEGER NOT NULL CHECK (key_version >= 1),
  key_id TEXT NOT NULL,
  recovery_blob_json TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  PRIMARY KEY (user_id, key_version)
);

CREATE TABLE IF NOT EXISTS auth_rate_limits (
  bucket_key TEXT PRIMARY KEY,
  attempt_count INTEGER NOT NULL DEFAULT 0,
  window_start_ms INTEGER NOT NULL,
  blocked_until_ms INTEGER NOT NULL DEFAULT 0,
  updated_at_ms INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_auth_rate_limits_updated
  ON auth_rate_limits (updated_at_ms);

CREATE TABLE IF NOT EXISTS account_deletion_receipts (
  user_id TEXT PRIMARY KEY,
  account_id_hash TEXT NOT NULL UNIQUE,
  receipt_json TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL
);
