-- Meridian Premium Mode — Initial Cloudflare D1 Relational Schema
-- Migration: 0001_premium_initial_schema.sql
--
-- Scope:
-- - Authenticated user accounts & entitlement verification boundary
-- - Server-side sessions & registered devices with revocation
-- - Multi-device sync records, mutation idempotency, cursors, and tombstones (90-day retention)
-- - Validated append-only XP ledger & day session mirrors for leaderboard integrity
-- - Community posts, comments, and moderation reports

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  user_id TEXT PRIMARY KEY,
  account_id_hash TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  display_name TEXT NOT NULL,
  handle TEXT NOT NULL UNIQUE,
  public_bio TEXT NOT NULL DEFAULT '',
  equipped_badge_id TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'deletion_pending', 'deleted')),
  current_sync_epoch INTEGER NOT NULL DEFAULT 1,
  -- Server-verified paid entitlement (NEVER writable by client mode toggle)
  has_premium_entitlement INTEGER NOT NULL DEFAULT 0 CHECK (has_premium_entitlement IN (0, 1)),
  subscription_status TEXT NOT NULL DEFAULT 'preview_free'
    CHECK (subscription_status IN ('none', 'preview_free', 'active', 'past_due', 'canceled', 'expired')),
  subscription_provider TEXT,
  subscription_external_id TEXT,
  subscription_period_end_iso TEXT,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  deleted_at_ms INTEGER
);

CREATE INDEX IF NOT EXISTS idx_users_status ON users (status);
CREATE INDEX IF NOT EXISTS idx_users_handle ON users (handle);

CREATE TABLE IF NOT EXISTS user_sessions (
  session_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  device_id TEXT,
  created_at_ms INTEGER NOT NULL,
  expires_at_ms INTEGER NOT NULL,
  last_seen_at_ms INTEGER NOT NULL,
  revoked_at_ms INTEGER
);

CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON user_sessions (user_id, revoked_at_ms);
CREATE INDEX IF NOT EXISTS idx_user_sessions_expires ON user_sessions (expires_at_ms);

CREATE TABLE IF NOT EXISTS devices (
  device_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  platform TEXT NOT NULL CHECK (platform IN ('web', 'pwa_desktop', 'pwa_mobile')),
  public_key_fingerprint TEXT,
  registered_at_ms INTEGER NOT NULL,
  last_seen_at_ms INTEGER NOT NULL,
  last_sync_at_ms INTEGER,
  revoked_at_ms INTEGER,
  PRIMARY KEY (user_id, device_id)
);

CREATE INDEX IF NOT EXISTS idx_devices_user_revoked ON devices (user_id, revoked_at_ms);

CREATE TABLE IF NOT EXISTS sync_records (
  user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  server_seq INTEGER NOT NULL,
  sync_epoch INTEGER NOT NULL DEFAULT 1,
  payload_json TEXT,
  encrypted_payload_json TEXT,
  updated_at_ms INTEGER NOT NULL,
  deleted_at_ms INTEGER,
  PRIMARY KEY (user_id, entity_type, entity_id)
);

CREATE INDEX IF NOT EXISTS idx_sync_records_pull
  ON sync_records (user_id, sync_epoch, server_seq);
CREATE INDEX IF NOT EXISTS idx_sync_records_tombstone_gc
  ON sync_records (user_id, deleted_at_ms)
  WHERE deleted_at_ms IS NOT NULL;

CREATE TABLE IF NOT EXISTS applied_mutations (
  user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  mutation_id TEXT NOT NULL,
  device_id TEXT NOT NULL,
  sync_epoch INTEGER NOT NULL,
  server_seq INTEGER NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  applied_at_ms INTEGER NOT NULL,
  PRIMARY KEY (user_id, mutation_id)
);

CREATE INDEX IF NOT EXISTS idx_applied_mutations_seq
  ON applied_mutations (user_id, sync_epoch, server_seq);

CREATE TABLE IF NOT EXISTS sync_cursors (
  user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  device_id TEXT NOT NULL,
  sync_epoch INTEGER NOT NULL,
  last_server_seq INTEGER NOT NULL DEFAULT 0,
  updated_at_ms INTEGER NOT NULL,
  PRIMARY KEY (user_id, device_id)
);

-- Validated append-only XP Ledger mirror for leaderboard score integrity.
-- Clients NEVER submit mutable XP totals; entries are derived from validated sync mutations.
CREATE TABLE IF NOT EXISTS xp_ledger_entries (
  user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  idempotency_key TEXT NOT NULL,
  record_id TEXT NOT NULL,
  source_type TEXT NOT NULL,
  source_entity_id TEXT NOT NULL,
  session_day_id TEXT NOT NULL,
  xp_amount INTEGER NOT NULL CHECK (xp_amount >= 0 AND xp_amount <= 500),
  status TEXT NOT NULL CHECK (status IN ('pending', 'committed', 'reversed')),
  label TEXT NOT NULL DEFAULT '',
  created_at_iso TEXT NOT NULL,
  committed_at_iso TEXT,
  server_seq INTEGER NOT NULL,
  sync_epoch INTEGER NOT NULL,
  PRIMARY KEY (user_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_xp_ledger_leaderboard
  ON xp_ledger_entries (status, committed_at_iso, user_id);
CREATE INDEX IF NOT EXISTS idx_xp_ledger_user_status
  ON xp_ledger_entries (user_id, status, session_day_id);

CREATE TABLE IF NOT EXISTS day_session_records (
  user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  day_id TEXT NOT NULL,
  time_zone TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('open', 'closing', 'closed')),
  committed_reward_count INTEGER NOT NULL DEFAULT 0,
  committed_xp_total INTEGER NOT NULL DEFAULT 0,
  closed_at_iso TEXT,
  server_seq INTEGER NOT NULL,
  sync_epoch INTEGER NOT NULL,
  PRIMARY KEY (user_id, day_id)
);

-- Premium Community: Posts, Comments, and Moderation Reports
CREATE TABLE IF NOT EXISTS community_posts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK (category IN ('milestone', 'habit_tip', 'reflection_prompt', 'accountability', 'question')),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'hidden_by_moderation', 'deleted')),
  report_count INTEGER NOT NULL DEFAULT 0,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  deleted_at_ms INTEGER
);

CREATE INDEX IF NOT EXISTS idx_community_posts_feed
  ON community_posts (status, created_at_ms DESC);
CREATE INDEX IF NOT EXISTS idx_community_posts_user
  ON community_posts (user_id, status, created_at_ms DESC);

CREATE TABLE IF NOT EXISTS community_comments (
  id TEXT PRIMARY KEY,
  post_id TEXT NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'hidden_by_moderation', 'deleted')),
  report_count INTEGER NOT NULL DEFAULT 0,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  deleted_at_ms INTEGER
);

CREATE INDEX IF NOT EXISTS idx_community_comments_post
  ON community_comments (post_id, status, created_at_ms ASC);
CREATE INDEX IF NOT EXISTS idx_community_comments_user
  ON community_comments (user_id, status);

CREATE TABLE IF NOT EXISTS community_reports (
  id TEXT PRIMARY KEY,
  reporter_user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  target_type TEXT NOT NULL CHECK (target_type IN ('post', 'comment')),
  target_id TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (reason IN ('spam', 'harassment', 'inappropriate', 'misinformation', 'other')),
  details TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'actioned', 'dismissed')),
  created_at_ms INTEGER NOT NULL,
  UNIQUE (reporter_user_id, target_type, target_id)
);

CREATE INDEX IF NOT EXISTS idx_community_reports_target
  ON community_reports (target_type, target_id);

CREATE TABLE IF NOT EXISTS account_lifecycle_events (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  account_id_hash TEXT NOT NULL,
  event_type TEXT NOT NULL,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at_ms INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_account_lifecycle_user
  ON account_lifecycle_events (user_id, created_at_ms DESC);
