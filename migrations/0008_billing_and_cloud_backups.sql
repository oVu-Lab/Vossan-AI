-- Vossan AI — Paid Monthly Billing, Payment Webhook Idempotency & Cloud Backups
-- Migration: 0008_billing_and_cloud_backups.sql
--
-- Strictly additive, forward-compatible migration on the existing MERIDIAN_DB database:
-- 1. `billing_customers`: Maps authenticated users to external payment-provider customer IDs.
--    NEVER stores payment card numbers, CVVs, or raw payment credentials.
-- 2. `subscriptions`: Authoritative monthly subscription lifecycle state per user.
--    Initial commercial release enforces monthly billing only (`billing_interval = 'month'`).
-- 3. `payment_webhook_events`: Idempotent payment provider webhook ledger preventing replay
--    or duplicate entitlement transitions.
-- 4. `cloud_backups`: D1-backed structured Premium cloud backups (initial & incremental) with
--    SHA-256 integrity checksums and strict per-user ownership.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS billing_customers (
  user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  external_customer_id TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  PRIMARY KEY (user_id, provider),
  UNIQUE (provider, external_customer_id)
);

CREATE INDEX IF NOT EXISTS idx_billing_customers_external
  ON billing_customers (provider, external_customer_id);

CREATE TABLE IF NOT EXISTS subscriptions (
  subscription_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  external_subscription_id TEXT NOT NULL,
  external_customer_id TEXT,
  product_id TEXT,
  price_id TEXT,
  currency TEXT NOT NULL DEFAULT 'usd',
  billing_interval TEXT NOT NULL DEFAULT 'month' CHECK (billing_interval = 'month'),
  status TEXT NOT NULL CHECK (
    status IN ('incomplete', 'trialing', 'active', 'past_due', 'canceled', 'unpaid', 'expired')
  ),
  cancel_at_period_end INTEGER NOT NULL DEFAULT 0 CHECK (cancel_at_period_end IN (0, 1)),
  current_period_start_iso TEXT,
  current_period_end_iso TEXT,
  canceled_at_iso TEXT,
  ended_at_iso TEXT,
  last_event_id TEXT,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  UNIQUE (provider, external_subscription_id)
);

CREATE INDEX IF NOT EXISTS idx_subscriptions_user_updated
  ON subscriptions (user_id, updated_at_ms DESC);

CREATE INDEX IF NOT EXISTS idx_subscriptions_status
  ON subscriptions (status, current_period_end_iso);

CREATE TABLE IF NOT EXISTS payment_webhook_events (
  provider TEXT NOT NULL,
  external_event_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  user_id TEXT,
  processing_status TEXT NOT NULL CHECK (processing_status IN ('processed', 'ignored', 'failed')),
  payload_sha256 TEXT NOT NULL,
  error_code TEXT,
  received_at_ms INTEGER NOT NULL,
  processed_at_ms INTEGER NOT NULL,
  PRIMARY KEY (provider, external_event_id)
);

CREATE INDEX IF NOT EXISTS idx_payment_webhook_events_user
  ON payment_webhook_events (user_id, received_at_ms DESC);

CREATE TABLE IF NOT EXISTS cloud_backups (
  backup_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  device_id TEXT NOT NULL,
  backup_type TEXT NOT NULL CHECK (backup_type IN ('initial', 'incremental')),
  parent_backup_id TEXT,
  backup_version INTEGER NOT NULL CHECK (backup_version >= 1),
  schema_version INTEGER NOT NULL DEFAULT 1 CHECK (schema_version >= 1),
  sync_epoch INTEGER NOT NULL DEFAULT 1 CHECK (sync_epoch >= 1),
  checksum_sha256 TEXT NOT NULL,
  encrypted INTEGER NOT NULL DEFAULT 0 CHECK (encrypted IN (0, 1)),
  payload_json TEXT NOT NULL,
  entity_counts_json TEXT NOT NULL DEFAULT '{}',
  byte_size INTEGER NOT NULL CHECK (byte_size >= 0),
  created_at_ms INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_cloud_backups_user_created
  ON cloud_backups (user_id, created_at_ms DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_cloud_backups_user_version
  ON cloud_backups (user_id, backup_version);
