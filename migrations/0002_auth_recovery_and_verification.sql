-- Meridian Premium Mode — Email Verification & Account Recovery Boundaries
-- Migration: 0002_auth_recovery_and_verification.sql
--
-- Adds `email_verified_at_ms` tracking and single-use SHA-256 hashed action tokens
-- for future email verification and password recovery providers.
-- No email delivery credentials are hardcoded; providers plug into EmailDeliveryProviderPort.

ALTER TABLE users ADD COLUMN email_verified_at_ms INTEGER;

CREATE TABLE IF NOT EXISTS auth_action_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  purpose TEXT NOT NULL CHECK (purpose IN ('email_verification', 'password_recovery')),
  created_at_ms INTEGER NOT NULL,
  expires_at_ms INTEGER NOT NULL,
  consumed_at_ms INTEGER
);

CREATE INDEX IF NOT EXISTS idx_auth_action_tokens_user_purpose
  ON auth_action_tokens (user_id, purpose, expires_at_ms);
