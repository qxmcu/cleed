-- Cleed migration 0002: sign-in, onboarding, posting, voting and notification support (Phase 2).

-- New-device detection (security email): one row per (member, device cookie hash).
CREATE TABLE known_devices (
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	device_hash TEXT NOT NULL,
	label TEXT,
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER)),
	PRIMARY KEY (user_id, device_hash)
) STRICT;

ALTER TABLE sessions ADD COLUMN device_hash TEXT;

-- Keyed HMAC of the verified email, so a new sign-in whose email matches an existing
-- account can be told to link instead (accounts are never merged by email).
ALTER TABLE identities ADD COLUMN email_hash TEXT;
CREATE INDEX identities_email_hash ON identities (email_hash);

-- Manual Builder queue: a Member's one build waits here for an admin.
CREATE TABLE builder_requests (
	id TEXT PRIMARY KEY,
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	post_id TEXT REFERENCES posts (id) ON DELETE SET NULL,
	method TEXT NOT NULL DEFAULT 'manual' CHECK (method IN ('manual')),
	status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'approved', 'declined')),
	note TEXT,
	decided_by TEXT,
	decided_at INTEGER,
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER))
) STRICT;
CREATE INDEX builder_requests_user ON builder_requests (user_id);
CREATE INDEX builder_requests_status ON builder_requests (status, created_at);

-- Karma ledger: every change with its source, so removals can reverse what content earned
-- and admins can see karma history.
CREATE TABLE karma_events (
	id TEXT PRIMARY KEY,
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	delta INTEGER NOT NULL,
	reason TEXT NOT NULL CHECK (reason IN (
		'upvote', 'downvote', 'vote_removed', 'helpful_feedback', 'accepted_answer',
		'ship_friday_top5', 'content_removed'
	)),
	source TEXT NOT NULL, -- e.g. post:<id>, comment:<id>
	actor_id TEXT,
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER))
) STRICT;
CREATE INDEX karma_events_user ON karma_events (user_id, created_at);
CREATE INDEX karma_events_source ON karma_events (source);

-- "Hide this post" from the card overflow menu.
CREATE TABLE hidden_posts (
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	post_id TEXT NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER)),
	PRIMARY KEY (user_id, post_id)
) STRICT;

-- listed = 0: imported builds live on the profile and their own page but stay out of feeds
-- until the member launches one. newcomer = 1: one of the author's first 3 posts
-- (no downvotes, "New here" badge). images: up to 4 {key, alt, w, h, ai, thumbhash}.
-- link_meta: unfurl result {title, description, site} fetched at write time.
ALTER TABLE posts ADD COLUMN listed INTEGER NOT NULL DEFAULT 1 CHECK (listed IN (0, 1));
ALTER TABLE posts ADD COLUMN newcomer INTEGER NOT NULL DEFAULT 0 CHECK (newcomer IN (0, 1));
ALTER TABLE posts ADD COLUMN images TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(images));
ALTER TABLE posts ADD COLUMN link_meta TEXT CHECK (link_meta IS NULL OR json_valid(link_meta));
ALTER TABLE posts ADD COLUMN body_hash TEXT;
ALTER TABLE posts ADD COLUMN slug TEXT NOT NULL DEFAULT '';

-- Comment threads load top-level comments by sort with keyset paging.
CREATE INDEX comments_post_depth_score ON comments (post_id, depth, score);
CREATE INDEX comments_post_depth_created ON comments (post_id, depth, created_at);

-- Unread count for the bell.
CREATE INDEX notifications_user_unread ON notifications (user_id, read_at);

-- Onboarding step 4 suggests people who share interests.
CREATE INDEX interests_topic_user ON interests (topic, user_id);

-- Flushing one member's outbox right after an event outside quiet hours.
CREATE INDEX notify_outbox_user ON notify_outbox (user_id, send_after);

-- The bell links each item straight to its page.
ALTER TABLE notifications ADD COLUMN url TEXT NOT NULL DEFAULT '/notifications';
