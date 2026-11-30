-- Vossan AI — Window 1 Final Integrity Audit Hardening
-- Migration: 0004_window1_audit_hardening.sql
--
-- Additive, forward-compatible migration:
-- Adds compact `expired_mutation_tombstones` so garbage-collecting expired
-- `applied_mutations` rows (> 90 days) can NEVER allow an old `mutation_id`
-- to be replayed as a new mutation, even if a client alters `clientUpdatedAtMs`.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS expired_mutation_tombstones (
  user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  mutation_id TEXT NOT NULL,
  sync_epoch INTEGER NOT NULL,
  expired_at_ms INTEGER NOT NULL,
  PRIMARY KEY (user_id, mutation_id)
);

CREATE INDEX IF NOT EXISTS idx_expired_mutation_tombstones_user_epoch
  ON expired_mutation_tombstones (user_id, sync_epoch);
