-- Moderation triage: grouped report queue with priority, decisions on member profiles, and the
-- moderator notification event. Additive only.

-- High priority sorts first in the queue: reports from under-18 accounts and reports of the
-- most harmful kinds (self-harm, doxxing, malware, sexual content, threats).
ALTER TABLE reports ADD COLUMN priority INTEGER NOT NULL DEFAULT 0 CHECK (priority IN (0, 1));

-- The triage queue groups open reports by target, highest priority first, oldest first.
CREATE INDEX reports_open_triage ON reports (priority, created_at, target) WHERE status = 'open';
CREATE INDEX reports_open_target ON reports (target, created_at) WHERE status = 'open';

-- A decision on a profile (user:<id>) has no content row, so its concurrency check uses this.
ALTER TABLE users ADD COLUMN moderation_version INTEGER NOT NULL DEFAULT 0;
