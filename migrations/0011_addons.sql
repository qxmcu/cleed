-- Last-minute add-ons (docs/last-minute-add-ons.md).

-- 1. Global interests: the topic list grows in code (src/lib/shared/interests.ts), so the
-- CHECK list goes; the API validates topics. Rebuild keeps rows and weights.
CREATE TABLE interests_new (
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	topic TEXT NOT NULL CHECK (length(topic) BETWEEN 1 AND 40),
	weight REAL NOT NULL DEFAULT 1.0,
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER)),
	PRIMARY KEY (user_id, topic)
) STRICT;
INSERT INTO interests_new (user_id, topic, weight, created_at)
	SELECT user_id, topic, weight, created_at FROM interests;
DROP TABLE interests;
ALTER TABLE interests_new RENAME TO interests;
CREATE INDEX interests_topic_user ON interests (topic, user_id);

-- 11. "AI slop" marks: one per member per post (builds are posts). posts.ai_marks counts them;
-- the label shows at 15 (src/lib/shared/ai-marks.ts).
ALTER TABLE posts ADD COLUMN ai_marks INTEGER NOT NULL DEFAULT 0;
CREATE TABLE ai_marks (
	post_id TEXT NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	created_at INTEGER NOT NULL,
	PRIMARY KEY (post_id, user_id)
) STRICT, WITHOUT ROWID;
CREATE INDEX ai_marks_user ON ai_marks (user_id);

-- 3. Reposts and quote posts. A quote post is a normal post with quote_of (a post or build) or
-- news_item_id (a news item). A plain repost is a post row with repost = 1, no body, and
-- listed = 0: it shows in followers' Following feeds, not in Latest or Top.
ALTER TABLE posts ADD COLUMN quote_of TEXT;
ALTER TABLE posts ADD COLUMN repost INTEGER NOT NULL DEFAULT 0 CHECK (repost IN (0, 1));
ALTER TABLE posts ADD COLUMN repost_count INTEGER NOT NULL DEFAULT 0;
CREATE INDEX posts_quote_of ON posts (quote_of) WHERE quote_of IS NOT NULL;
CREATE UNIQUE INDEX posts_one_repost ON posts (author_id, quote_of)
	WHERE repost = 1 AND quote_of IS NOT NULL AND status = 'live';
CREATE UNIQUE INDEX posts_one_news_repost ON posts (author_id, news_item_id)
	WHERE repost = 1 AND news_item_id IS NOT NULL AND status = 'live';
ALTER TABLE news_items ADD COLUMN repost_count INTEGER NOT NULL DEFAULT 0;

-- 4. Private communities: invite-only, hidden from the directory and search. Their posts stay
-- inside the community (also_main = 0). Invites are links with a hashed token.
ALTER TABLE communities ADD COLUMN visibility TEXT NOT NULL DEFAULT 'public'
	CHECK (visibility IN ('public', 'private'));
CREATE TABLE community_invites (
	token_hash TEXT PRIMARY KEY,
	community_id TEXT NOT NULL REFERENCES communities (id) ON DELETE CASCADE,
	created_by TEXT REFERENCES users (id) ON DELETE SET NULL,
	created_at INTEGER NOT NULL,
	expires_at INTEGER NOT NULL,
	max_uses INTEGER NOT NULL,
	uses INTEGER NOT NULL DEFAULT 0,
	revoked_at INTEGER
) STRICT;
CREATE INDEX community_invites_community ON community_invites (community_id, created_at);
