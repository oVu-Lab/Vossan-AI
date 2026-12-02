-- Migration 0007: Jurisdiction-Aware Platform Eligibility Metadata
-- Preserves existing 0006 columns for backward-compatible migration of legacy adult accounts.
-- Adds a single nullable JSON column for structured PlatformEligibilityDeclaration records
-- without introducing extra D1 tables or background write amplification.

ALTER TABLE users ADD COLUMN eligibility_json TEXT;
