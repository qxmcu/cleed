-- Community blocks, and the Active and Controversial community sorts.

-- A member hides a whole community for themselves: its posts leave their feeds and search,
-- and its page shows a "You blocked this community" state with Unblock.
CREATE TABLE community_blocks (
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	community_id TEXT NOT NULL REFERENCES communities (id) ON DELETE CASCADE,
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER)),
	PRIMARY KEY (user_id, community_id)
) STRICT, WITHOUT ROWID;

-- Controversy = (ups + downs) ^ (min / max) when a post has both; written by the hourly
-- hot-scores job next to hot_score, never per request.
ALTER TABLE posts ADD COLUMN controversy REAL NOT NULL DEFAULT 0;
CREATE INDEX posts_community_active ON posts (community_id, last_activity_at) WHERE status = 'live';
CREATE INDEX posts_community_controversy ON posts (community_id, controversy) WHERE status = 'live';
