-- Vossan AI — Window 1 Data Integrity, Idempotency & Separated Entitlement/Sync Metadata
-- Migration: 0003_window1_integrity_and_idempotency.sql
--
-- Additive, forward-compatible migration (never drops or destroys existing production records):
-- 1. Hardens `applied_mutations` with operation_type, payload_hash, resulting_version,
--    and explicit 90-day expires_at_ms retention tracking.
-- 2. Enforces monotonic per-(user_id, sync_epoch) server_seq uniqueness on `sync_records`
--    and `applied_mutations`, and per-user deterministic record_id uniqueness on `xp_ledger_entries`.
-- 3. Separates Premium entitlement state (`premium_entitlements`, `entitlement_events`) and
--    sync metadata (`sync_metadata`) from `users` account metadata while preserving legacy columns.

PRAGMA foreign_keys = ON;

-- 1. Idempotency & replay-protection columns on applied_mutations
ALTER TABLE applied_mutations ADD COLUMN operation_type TEXT NOT NULL DEFAULT 'upsert';
ALTER TABLE applied_mutations ADD COLUMN payload_hash TEXT NOT NULL DEFAULT '';
ALTER TABLE applied_mutations ADD COLUMN resulting_version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE applied_mutations ADD COLUMN expires_at_ms INTEGER;

-- Backfill explicit 90-day retention expiry (90 * 24 * 60 * 60 * 1000 = 7776000000 ms)
UPDATE applied_mutations
SET expires_at_ms = applied_at_ms + 7776000000
WHERE expires_at_ms IS NULL;

CREATE INDEX IF NOT EXISTS idx_applied_mutations_expires
  ON applied_mutations (user_id, expires_at_ms)
  WHERE expires_at_ms IS NOT NULL;

-- 2. Enforce strict monotonic sequence uniqueness at the relational layer
CREATE UNIQUE INDEX IF NOT EXISTS idx_applied_mutations_unique_seq
  ON applied_mutations (user_id, sync_epoch, server_seq);

CREATE UNIQUE INDEX IF NOT EXISTS idx_sync_records_unique_seq
  ON sync_records (user_id, sync_epoch, server_seq);

-- 3. Enforce deterministic reward record_id uniqueness per user in XP Ledger mirror
CREATE UNIQUE INDEX IF NOT EXISTS idx_xp_ledger_user_record_id
  ON xp_ledger_entries (user_id, record_id);

-- 4. Separated Premium Entitlement State (Window 4 contract; kept in sync with users columns)
CREATE TABLE IF NOT EXISTS premium_entitlements (
  user_id TEXT PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
  account_id_hash TEXT NOT NULL UNIQUE,
  has_premium_entitlement INTEGER NOT NULL DEFAULT 0 CHECK (has_premium_entitlement IN (0, 1)),
  subscription_status TEXT NOT NULL DEFAULT 'preview_free'
    CHECK (subscription_status IN ('none', 'preview_free', 'active', 'past_due', 'canceled', 'expired')),
  provider TEXT,
  external_subscription_id TEXT,
  current_period_end_iso TEXT,
  last_verified_event_id TEXT,
  updated_at_ms INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_premium_entitlements_status
  ON premium_entitlements (subscription_status, has_premium_entitlement);

-- Backfill existing users into premium_entitlements
INSERT OR IGNORE INTO premium_entitlements (
  user_id,
  account_id_hash,
  has_premium_entitlement,
  subscription_status,
  provider,
  external_subscription_id,
  current_period_end_iso,
  updated_at_ms
)
SELECT
  user_id,
  account_id_hash,
  has_premium_entitlement,
  subscription_status,
  subscription_provider,
  subscription_external_id,
  subscription_period_end_iso,
  updated_at_ms
FROM users;

-- Idempotent verified subscription lifecycle event log (prevents webhook replay double-application)
CREATE TABLE IF NOT EXISTS entitlement_events (
  event_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (
    event_type IN (
      'subscription_created',
      'subscription_renewed',
      'subscription_canceled',
      'subscription_expired',
      'entitlement_revoked'
    )
  ),
  occurred_at_iso TEXT NOT NULL,
  applied_at_ms INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_entitlement_events_user
  ON entitlement_events (user_id, applied_at_ms DESC);

-- 5. Separated Sync Metadata Table (per-account epoch, sequence watermark, GC timestamps)
CREATE TABLE IF NOT EXISTS sync_metadata (
  user_id TEXT PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
  current_sync_epoch INTEGER NOT NULL DEFAULT 1 CHECK (current_sync_epoch >= 1),
  last_committed_seq INTEGER NOT NULL DEFAULT 0 CHECK (last_committed_seq >= 0),
  last_tombstone_gc_at_ms INTEGER,
  last_idempotency_gc_at_ms INTEGER,
  updated_at_ms INTEGER NOT NULL
);

INSERT OR IGNORE INTO sync_metadata (
  user_id,
  current_sync_epoch,
  last_committed_seq,
  updated_at_ms
)
SELECT
  u.user_id,
  u.current_sync_epoch,
  COALESCE((SELECT MAX(sr.server_seq) FROM sync_records sr WHERE sr.user_id = u.user_id AND sr.sync_epoch = u.current_sync_epoch), 0),
  u.updated_at_ms
FROM users u;
