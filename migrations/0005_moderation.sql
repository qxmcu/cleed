-- State for private AI review, appeal-only authentication and human decisions.
ALTER TABLE posts ADD COLUMN moderation_version INTEGER NOT NULL DEFAULT 0;
ALTER TABLE posts ADD COLUMN community_pinned INTEGER NOT NULL DEFAULT 0 CHECK (community_pinned IN (0, 1));
ALTER TABLE posts ADD COLUMN community_hidden INTEGER NOT NULL DEFAULT 0 CHECK (community_hidden IN (0, 1));
ALTER TABLE comments ADD COLUMN moderation_version INTEGER NOT NULL DEFAULT 0;
ALTER TABLE ai_labels ADD COLUMN content_version INTEGER NOT NULL DEFAULT 0;
ALTER TABLE ai_labels ADD COLUMN suggested_flair TEXT;
ALTER TABLE ai_labels ADD COLUMN disposition TEXT CHECK (disposition IN ('live', 'review', 'held', 'removed'));
ALTER TABLE reports ADD COLUMN community_id TEXT REFERENCES communities (id);
ALTER TABLE reports ADD COLUMN escalated_at INTEGER;

CREATE INDEX ai_labels_review ON ai_labels (created_at, id) WHERE needs_human = 1 AND overturned = 0;
CREATE INDEX moderation_actions_month ON moderation_actions (created_at, id);
CREATE INDEX posts_moderation_held ON posts (created_at, id) WHERE status = 'held';
CREATE INDEX comments_moderation_held ON comments (created_at, id) WHERE status = 'held';

CREATE TABLE moderation_backlog (
	target TEXT PRIMARY KEY,
	retry_at INTEGER NOT NULL
) STRICT;
CREATE INDEX moderation_backlog_retry ON moderation_backlog (retry_at, target);

CREATE TABLE moderation_controls (
	key TEXT PRIMARY KEY,
	value TEXT NOT NULL CHECK (json_valid(value))
) STRICT;

CREATE TABLE moderation_rubrics (
	id TEXT PRIMARY KEY,
	prompt TEXT NOT NULL,
	created_at INTEGER NOT NULL
) STRICT;

CREATE TABLE moderation_cases (
	id TEXT PRIMARY KEY REFERENCES moderation_actions (id),
	user_id TEXT REFERENCES users (id) ON DELETE SET NULL,
	evidence_summary TEXT NOT NULL,
	previous_content_status TEXT,
	previous_held_reason TEXT,
	confirm_by INTEGER,
	confirmed_at INTEGER,
	lifted_at INTEGER
) STRICT;
CREATE INDEX moderation_cases_user ON moderation_cases (user_id, id);
CREATE INDEX moderation_cases_due ON moderation_cases (confirm_by, id)
	WHERE confirm_by IS NOT NULL AND confirmed_at IS NULL AND lifted_at IS NULL;

CREATE TABLE appeal_sessions (
	id TEXT PRIMARY KEY,
	case_id TEXT NOT NULL REFERENCES moderation_cases (id),
	expires_at INTEGER NOT NULL
) STRICT;
CREATE INDEX appeal_sessions_expires ON appeal_sessions (expires_at);
CREATE INDEX appeal_sessions_case ON appeal_sessions (case_id);

CREATE TABLE moderation_case_fingerprints (
	case_id TEXT NOT NULL REFERENCES moderation_cases (id),
	hmac TEXT NOT NULL,
	PRIMARY KEY (case_id, hmac)
) STRICT;
CREATE INDEX moderation_case_fingerprints_hmac ON moderation_case_fingerprints (hmac);

CREATE INDEX ai_labels_version ON ai_labels (target, content_version, id);
CREATE INDEX users_role_status ON users (role, status);
CREATE INDEX grievances_open_received ON grievances (received_at, id) WHERE resolved_at IS NULL;
CREATE INDEX reports_community_open ON reports (community_id, created_at, id) WHERE status = 'open';
CREATE INDEX posts_community_moderation ON posts (community_id, community_hidden, created_at);
CREATE INDEX reports_reporter_status ON reports (reporter_id, status, target);
CREATE INDEX users_creation ON users (created_at);
