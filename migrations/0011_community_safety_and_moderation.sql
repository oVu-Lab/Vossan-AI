-- Vossan AI — Community Safety & Moderation (PR 3)
-- Migration: 0011_community_safety_and_moderation.sql
-- Verified base tables: `users`, `community_posts`, `community_comments`,
-- `community_reports` from 0001_premium_initial_schema.sql; age-band columns
-- from 0010_age_bands_and_health_consent.sql.
--
-- Community safety state on users:
-- - community_banned_at_ms / community_banned_reason: permanent Community ban
--   (set by the strike ladder or an immediate severe-violation ban).
-- - community_paused_until_ms: end of a 24h pause / 7d suspension strike.
-- - community_guidelines_accepted_at_ms: user accepted the Community Guidelines.
-- - community_ai_moderation_consented_at_ms: user consented to optional AI
--   screening of their posts/comments (NULL = not consented; withdrawal clears it).
--
-- Segment isolation: community_posts.segment ('teen' | 'adult') is set from the
-- author's effective age band at insert time. Pre-migration rows (none in
-- production at launch) default to 'adult'.
--
-- legal_hold on posts/comments preserves evidence for mandatory reporting
-- (CSAM/NCMEC) even when the author's account is purged.
--
-- community_reports gains brigading_detected + admin_note so a coordinated
-- report flood is flagged for admin review instead of auto-hiding content.

ALTER TABLE users ADD COLUMN community_banned_at_ms INTEGER;
ALTER TABLE users ADD COLUMN community_banned_reason TEXT;
ALTER TABLE users ADD COLUMN community_paused_until_ms INTEGER;
ALTER TABLE users ADD COLUMN community_guidelines_accepted_at_ms INTEGER;
ALTER TABLE users ADD COLUMN community_ai_moderation_consented_at_ms INTEGER;
ALTER TABLE users ADD COLUMN community_ai_moderation_declined_at_ms INTEGER;

ALTER TABLE community_posts ADD COLUMN segment TEXT NOT NULL DEFAULT 'adult' CHECK (segment IN ('teen', 'adult'));
ALTER TABLE community_posts ADD COLUMN legal_hold INTEGER NOT NULL DEFAULT 0;
ALTER TABLE community_comments ADD COLUMN legal_hold INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_community_posts_segment
  ON community_posts (segment, status, created_at_ms DESC);

-- Rebuild community_reports with the expanded report-reason set. SQLite cannot
-- alter a CHECK constraint in place, so the table is recreated with the same
-- columns, foreign key, and unique constraint plus the two new columns.
CREATE TABLE community_reports_new (
  id TEXT PRIMARY KEY,
  reporter_user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  target_type TEXT NOT NULL CHECK (target_type IN ('post', 'comment', 'leaderboard_nickname')),
  target_id TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (reason IN ('spam', 'harassment', 'inappropriate', 'misinformation', 'other', 'eating_disorder_self_harm', 'sexual_content', 'personal_contact_info', 'under_13', 'illegal_harmful')),
  details TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'actioned', 'dismissed')),
  brigading_detected INTEGER NOT NULL DEFAULT 0,
  admin_note TEXT NOT NULL DEFAULT '',
  created_at_ms INTEGER NOT NULL,
  UNIQUE (reporter_user_id, target_type, target_id)
);

INSERT INTO community_reports_new
  (id, reporter_user_id, target_type, target_id, reason, details, status, brigading_detected, admin_note, created_at_ms)
  SELECT id, reporter_user_id, target_type, target_id, reason, details, status, 0, '', created_at_ms
  FROM community_reports;

DROP TABLE community_reports;
ALTER TABLE community_reports_new RENAME TO community_reports;

CREATE INDEX IF NOT EXISTS idx_community_reports_target
  ON community_reports (target_type, target_id);

CREATE TABLE IF NOT EXISTS community_user_blocks (
  id TEXT PRIMARY KEY,
  blocker_user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  blocked_user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  created_at_ms INTEGER NOT NULL,
  UNIQUE (blocker_user_id, blocked_user_id)
);

CREATE INDEX IF NOT EXISTS idx_community_user_blocks_blocker
  ON community_user_blocks (blocker_user_id, created_at_ms DESC);
CREATE INDEX IF NOT EXISTS idx_community_user_blocks_blocked
  ON community_user_blocks (blocked_user_id);

-- Edit history: prior comment/post bodies are kept for moderation review when a
-- user edits their content after posting.
CREATE TABLE IF NOT EXISTS community_content_edits (
  id TEXT PRIMARY KEY,
  content_type TEXT NOT NULL CHECK (content_type IN ('post', 'comment')),
  content_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  previous_body TEXT NOT NULL,
  edited_at_ms INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_community_content_edits_content
  ON community_content_edits (content_type, content_id, edited_at_ms DESC);

-- Strike ladder: warning -> pause_24h -> suspend_7d -> permanent_ban.
-- expires_at_ms is NULL for warnings and permanent bans.
CREATE TABLE IF NOT EXISTS community_strikes (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  strike_type TEXT NOT NULL CHECK (strike_type IN ('warning', 'pause_24h', 'suspend_7d', 'permanent_ban')),
  reason TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL,
  expires_at_ms INTEGER,
  resolved_at_ms INTEGER,
  appeal_status TEXT NOT NULL DEFAULT 'none' CHECK (appeal_status IN ('none', 'pending', 'upheld', 'overturned'))
);

CREATE INDEX IF NOT EXISTS idx_community_strikes_user
  ON community_strikes (user_id, created_at_ms DESC);

-- Non-identifying moderation audit trail. details_json must NEVER contain an
-- email address; it stores accountIdHash/userId and moderation metadata only.
CREATE TABLE IF NOT EXISTS moderation_audit_log (
  id TEXT PRIMARY KEY,
  actor_user_id TEXT,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  account_id_hash TEXT,
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at_ms INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_moderation_audit_log_action
  ON moderation_audit_log (action, created_at_ms DESC);
CREATE INDEX IF NOT EXISTS idx_moderation_audit_log_target
  ON moderation_audit_log (target_type, target_id);
