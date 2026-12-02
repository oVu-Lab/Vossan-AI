-- Vossan AI — Age Requirement (18+) & Versioned Consent Records
-- Migration: 0006_age_requirement_and_consent.sql

ALTER TABLE users ADD COLUMN age_confirmed_18_plus INTEGER NOT NULL DEFAULT 0 CHECK (age_confirmed_18_plus IN (0, 1));
ALTER TABLE users ADD COLUMN age_policy_version INTEGER;
ALTER TABLE users ADD COLUMN age_confirmed_at_ms INTEGER;
