-- Phase 5: legal and teen consent (build-spec › Legal, Teen path and consent, Settings › Your data
-- and Delete account, Key user flows 2, 11 and 12). Additive only.

-- Checkpoint 16: export and delete need a fresh sign-in with a linked provider on this session.
ALTER TABLE sessions ADD COLUMN reauth_at INTEGER;

-- When a member last saw (or was emailed) the 3-monthly rules reminder.
ALTER TABLE users ADD COLUMN rules_reminded_at INTEGER;
UPDATE users SET rules_reminded_at = created_at;
CREATE INDEX users_rules_reminded ON users (rules_reminded_at);
CREATE INDEX users_deleting ON users (status, deletion_requested_at);

-- A declined or expired teen account is deleted with its data. The session hash is kept for
-- 30 days, without any personal data, so the teen sees "Your account wasn't approved" next visit.
CREATE TABLE consent_outcomes (
	session_hash TEXT PRIMARY KEY,
	outcome TEXT NOT NULL CHECK (outcome IN ('declined', 'expired')),
	expires_at INTEGER NOT NULL
) STRICT;
CREATE INDEX consent_outcomes_expires ON consent_outcomes (expires_at);
CREATE INDEX parent_consent_open ON parent_consent_requests (expires_at) WHERE outcome IS NULL;

-- Data export links (Key user flow 11): one token per request, valid 7 days.
CREATE TABLE data_exports (
	id TEXT PRIMARY KEY,
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	token_hash TEXT NOT NULL,
	expires_at INTEGER NOT NULL,
	downloaded_at INTEGER,
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER))
) STRICT;
CREATE UNIQUE INDEX data_exports_token ON data_exports (token_hash);
CREATE INDEX data_exports_user ON data_exports (user_id, created_at);

-- Grievance escalation: the emergency runbook repeats the alert every 15 minutes until acknowledged.
ALTER TABLE grievances ADD COLUMN escalated_at INTEGER;
ALTER TABLE grievances ADD COLUMN escalations INTEGER NOT NULL DEFAULT 0;
CREATE INDEX grievances_unacked ON grievances (received_at) WHERE ack_at IS NULL;
CREATE INDEX grievances_received ON grievances (received_at);
