-- Vossan AI — Required Community AI Screening (Cloudflare Workers AI / Llama Guard)
-- Migration: 0012_required_ai_screening.sql
--
-- Changes:
-- 1. users.community_screening_notice_shown_at_ms: records the one-time
--    disclosure notice timestamp (NOT a consent; existing consent columns are
--    preserved intact for schema compatibility and no longer read for gating).
-- 2. Rebuild community_posts and community_comments to allow status = 'pending_review'
--    when Workers AI errors or times out (never publish unscreened content).
-- 3. community_screening_appeals: allows users whose post/comment was blocked
--    by automated Layer 2 screening to request human review through the
--    existing /api/community/appeals flow without issuing a strike.

ALTER TABLE users ADD COLUMN community_screening_notice_shown_at_ms INTEGER;

CREATE TABLE community_posts_new (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK (category IN ('milestone', 'habit_tip', 'reflection_prompt', 'accountability', 'question')),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'pending_review', 'hidden_by_moderation', 'deleted')),
  report_count INTEGER NOT NULL DEFAULT 0,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  deleted_at_ms INTEGER,
  segment TEXT NOT NULL DEFAULT 'adult' CHECK (segment IN ('teen', 'adult')),
  legal_hold INTEGER NOT NULL DEFAULT 0
);

INSERT INTO community_posts_new
  (id, user_id, category, title, body, status, report_count, created_at_ms, updated_at_ms, deleted_at_ms, segment, legal_hold)
  SELECT id, user_id, category, title, body, status, report_count, created_at_ms, updated_at_ms, deleted_at_ms, segment, legal_hold
  FROM community_posts;

CREATE TABLE community_comments_new (
  id TEXT PRIMARY KEY,
  post_id TEXT NOT NULL REFERENCES community_posts_new(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'pending_review', 'hidden_by_moderation', 'deleted')),
  report_count INTEGER NOT NULL DEFAULT 0,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  deleted_at_ms INTEGER,
  legal_hold INTEGER NOT NULL DEFAULT 0
);

INSERT INTO community_comments_new
  (id, post_id, user_id, body, status, report_count, created_at_ms, updated_at_ms, deleted_at_ms, legal_hold)
  SELECT id, post_id, user_id, body, status, report_count, created_at_ms, updated_at_ms, deleted_at_ms, legal_hold
  FROM community_comments;

DROP TABLE community_comments;
DROP TABLE community_posts;

ALTER TABLE community_posts_new RENAME TO community_posts;
ALTER TABLE community_comments_new RENAME TO community_comments;

CREATE INDEX IF NOT EXISTS idx_community_posts_feed
  ON community_posts (status, created_at_ms DESC);
CREATE INDEX IF NOT EXISTS idx_community_posts_user
  ON community_posts (user_id, status, created_at_ms DESC);
CREATE INDEX IF NOT EXISTS idx_community_posts_segment
  ON community_posts (segment, status, created_at_ms DESC);
CREATE INDEX IF NOT EXISTS idx_community_comments_post
  ON community_comments (post_id, status, created_at_ms ASC);
CREATE INDEX IF NOT EXISTS idx_community_comments_user
  ON community_comments (user_id, status);

CREATE TABLE IF NOT EXISTS community_screening_appeals (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  target_type TEXT NOT NULL CHECK (target_type IN ('post', 'comment')),
  mapped_category TEXT NOT NULL,
  user_reason TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'upheld', 'overturned')),
  created_at_ms INTEGER NOT NULL,
  resolved_at_ms INTEGER
);

CREATE INDEX IF NOT EXISTS idx_community_screening_appeals_user
  ON community_screening_appeals (user_id, created_at_ms DESC);
CREATE INDEX IF NOT EXISTS idx_community_screening_appeals_status
  ON community_screening_appeals (status, created_at_ms DESC);
