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

-- 8–9. Photos and GIFs in comments and chat. Uploads also take small GIFs (still ≤ 200 KB,
-- magic bytes checked). gif_library is the Cleed-hosted GIF set admins curate: the only GIFs
-- allowed in chats with under-18s. A comment carries at most one photo or GIF.
CREATE TABLE media_new (
	sha256 TEXT PRIMARY KEY,
	r2_key TEXT NOT NULL,
	uploader_id TEXT REFERENCES users (id) ON DELETE SET NULL,
	mime TEXT NOT NULL CHECK (mime IN ('image/webp', 'image/png', 'image/jpeg', 'image/gif')),
	bytes INTEGER NOT NULL CHECK (bytes <= 204800),
	ai_generated INTEGER NOT NULL DEFAULT 0 CHECK (ai_generated IN (0, 1)),
	ref_count INTEGER NOT NULL DEFAULT 0,
	width INTEGER NOT NULL,
	height INTEGER NOT NULL,
	thumbhash TEXT,
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER))
) STRICT;
INSERT INTO media_new SELECT sha256, r2_key, uploader_id, mime, bytes, ai_generated, ref_count,
	width, height, thumbhash, created_at FROM media;
DROP TABLE media;
ALTER TABLE media_new RENAME TO media;
CREATE INDEX media_uploader ON media (uploader_id);

CREATE TABLE gif_library (
	seq INTEGER PRIMARY KEY,
	sha256 TEXT NOT NULL UNIQUE REFERENCES media (sha256),
	title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 80),
	tags TEXT NOT NULL DEFAULT '' CHECK (length(tags) <= 200),
	added_by TEXT REFERENCES users (id) ON DELETE SET NULL,
	removed INTEGER NOT NULL DEFAULT 0 CHECK (removed IN (0, 1)),
	created_at INTEGER NOT NULL
) STRICT;
CREATE INDEX gif_library_live ON gif_library (removed, seq);

ALTER TABLE comments ADD COLUMN media TEXT CHECK (media IS NULL OR json_valid(media));

-- Build discovery (item 10): a launch directory of builds already posted on Cleed.
-- One listing per build, by its author. Upvotes are one per member; leaderboards rank
-- listings made in a period (today, this week, this month, all time) by upvotes.
CREATE TABLE discover_listings (
	post_id TEXT PRIMARY KEY REFERENCES builds (post_id) ON DELETE CASCADE,
	author_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	tagline TEXT NOT NULL CHECK (length(tagline) BETWEEN 1 AND 80),
	description TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 500),
	logo_key TEXT REFERENCES media (sha256),
	repo_url TEXT CHECK (repo_url IS NULL OR length(repo_url) <= 500),
	live_url TEXT CHECK (live_url IS NULL OR length(live_url) <= 500),
	upvotes INTEGER NOT NULL DEFAULT 0,
	removed INTEGER NOT NULL DEFAULT 0 CHECK (removed IN (0, 1)),
	listed_at INTEGER NOT NULL
) STRICT;
CREATE INDEX discover_listed ON discover_listings (removed, listed_at);
CREATE INDEX discover_top ON discover_listings (removed, upvotes, listed_at);
CREATE INDEX discover_author ON discover_listings (author_id, listed_at);

CREATE TABLE discover_votes (
	post_id TEXT NOT NULL REFERENCES discover_listings (post_id) ON DELETE CASCADE,
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	created_at INTEGER NOT NULL,
	PRIMARY KEY (post_id, user_id)
) STRICT, WITHOUT ROWID;
CREATE INDEX discover_votes_user ON discover_votes (user_id, created_at);

-- Group chats (item 6). A group is a dm_conversations row with kind 'group' and pair_key
-- 'group:<id>'. Groups are split by age: 'teen' groups hold only under-18s (teen chat rules:
-- no links or own photos, safety checks), 'none' groups only adults. Community groups belong
-- to a community: access 'community' means any member can join from the community page;
-- 'invite' groups (inside a community or not) are private, joined only by invitation.
ALTER TABLE dm_conversations ADD COLUMN kind TEXT NOT NULL DEFAULT 'direct' CHECK (kind IN ('direct', 'group'));
ALTER TABLE dm_conversations ADD COLUMN name TEXT CHECK (name IS NULL OR length(name) BETWEEN 1 AND 60);
ALTER TABLE dm_conversations ADD COLUMN community_id TEXT REFERENCES communities (id) ON DELETE CASCADE;
ALTER TABLE dm_conversations ADD COLUMN group_access TEXT CHECK (group_access IS NULL OR group_access IN ('community', 'invite'));
ALTER TABLE dm_conversations ADD COLUMN member_count INTEGER NOT NULL DEFAULT 0;
CREATE INDEX dm_groups_community ON dm_conversations (community_id, group_access) WHERE kind = 'group';
-- Roles in a group: one owner, any number of mods (add and remove members, rename), members.
ALTER TABLE dm_members ADD COLUMN role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'mod', 'member'));
CREATE INDEX dm_members_conversation ON dm_members (conversation_id, role);

-- Chat storage limits (item 7).
-- Uploads made for a chat are scoped 'dm': they can't be reused on public pages, and they are
-- deleted from R2 30 days after they were sent. Re-uploading the same file publicly makes it
-- 'public' (it is then never deleted by the chat job).
ALTER TABLE media ADD COLUMN scope TEXT NOT NULL DEFAULT 'public' CHECK (scope IN ('public', 'dm'));
CREATE INDEX dm_messages_media_age ON dm_messages (created_at) WHERE media_sha IS NOT NULL;
CREATE INDEX dm_messages_media_sha ON dm_messages (media_sha) WHERE media_sha IS NOT NULL;
ALTER TABLE dm_messages ADD COLUMN media_expired INTEGER NOT NULL DEFAULT 0 CHECK (media_expired IN (0, 1));
-- Old messages (90+ days) are packed into compressed, encrypted blocks of up to 100 messages:
-- one row instead of a hundred, with no per-message indexes. Archived messages are read-only.
CREATE INDEX dm_messages_created ON dm_messages (created_at);
CREATE INDEX dm_hidden_message ON dm_hidden (message_id);
CREATE TABLE dm_archives (
	conversation_id TEXT NOT NULL REFERENCES dm_conversations (id) ON DELETE CASCADE,
	from_seq INTEGER NOT NULL,
	to_seq INTEGER NOT NULL,
	count INTEGER NOT NULL,
	data_enc TEXT NOT NULL,
	created_at INTEGER NOT NULL,
	PRIMARY KEY (conversation_id, to_seq)
) STRICT, WITHOUT ROWID;
