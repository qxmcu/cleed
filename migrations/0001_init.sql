-- Cleed migration 0001: the full data model from docs/build-spec.md › Data model,
-- including the kickoff decisions of 12 Dec 2026.
--
-- Conventions
--   * IDs are ULIDs (TEXT, sortable by time).
--   * Every table has created_at: INTEGER milliseconds since the Unix epoch, UTC.
--   * Columns ending in _enc hold AES-GCM ciphertext (base64) made with a Worker secret.
--   * JSON columns are TEXT checked with json_valid().
--   * Every feed / lookup path has an index; queries use keyset pagination.

-- D1 enforces foreign keys by default.

-- ───────────────────────────── Accounts ─────────────────────────────

CREATE TABLE users (
	seq INTEGER PRIMARY KEY, -- stable rowid for users_fts
	id TEXT NOT NULL UNIQUE,
	handle TEXT NOT NULL COLLATE NOCASE,
	display_name TEXT NOT NULL,
	avatar_key TEXT,
	one_liner TEXT,
	bio TEXT,
	city TEXT,
	links TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(links)),
	open_to TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(open_to)),
	birth_ym TEXT CHECK (birth_ym GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
	age_band TEXT CHECK (age_band IN ('14-17', '18+')),
	status TEXT NOT NULL DEFAULT 'onboarding'
		CHECK (status IN ('onboarding', 'awaiting_parent', 'active', 'cooloff', 'banned', 'deleting')),
	cooloff_until INTEGER,
	role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'admin')),
	is_builder INTEGER NOT NULL DEFAULT 0 CHECK (is_builder IN (0, 1)),
	builder_method TEXT CHECK (builder_method IN ('github', 'gitlab', 'behance', 'dribbble', 'itchio', 'site', 'manual')),
	karma INTEGER NOT NULL DEFAULT 0,
	craft_rank TEXT NOT NULL DEFAULT 'apprentice'
		CHECK (craft_rank IN ('apprentice', 'maker', 'craftsperson', 'master')),
	theme TEXT NOT NULL DEFAULT 'system' CHECK (theme IN ('dark', 'paper', 'system')),
	accent TEXT,
	motif TEXT,
	prefs TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(prefs)),
	terms_version TEXT,
	privacy_version TEXT,
	onboarding_step INTEGER NOT NULL DEFAULT 1 CHECK (onboarding_step BETWEEN 1 AND 6),
	handle_changed_at INTEGER,
	deletion_requested_at INTEGER,
	post_count INTEGER NOT NULL DEFAULT 0,
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER)),
	updated_at INTEGER
) STRICT;
CREATE UNIQUE INDEX users_handle ON users (handle);
CREATE INDEX users_status ON users (status);

CREATE TABLE identities (
	id TEXT PRIMARY KEY,
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	provider TEXT NOT NULL CHECK (provider IN ('github', 'google', 'discord', 'gitlab')),
	provider_user_id TEXT NOT NULL,
	provider_handle TEXT,
	email_enc TEXT,
	email_verified INTEGER NOT NULL DEFAULT 0 CHECK (email_verified IN (0, 1)),
	linked_at INTEGER NOT NULL,
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER))
) STRICT;
CREATE UNIQUE INDEX identities_provider_user ON identities (provider, provider_user_id);
CREATE INDEX identities_user ON identities (user_id);

-- id is the SHA-256 of the session token; the raw token only lives in the cookie.
CREATE TABLE sessions (
	id TEXT PRIMARY KEY,
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	device TEXT,
	ip_city TEXT,
	last_seen INTEGER NOT NULL,
	expires_at INTEGER NOT NULL,
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER))
) STRICT;
CREATE INDEX sessions_user ON sessions (user_id);
CREATE INDEX sessions_expires ON sessions (expires_at);

-- Append-only consent log (Legal › consent checkpoints). Withdrawing adds a new row.
-- No foreign key: records outlive account deletion for as long as the law requires.
CREATE TABLE consents (
	id TEXT PRIMARY KEY,
	user_id TEXT NOT NULL,
	type TEXT NOT NULL CHECK (type IN (
		'terms', 'privacy_core', 'age_declaration', 'personalisation', 'mature_content',
		'parent_consent', 'content_ack', 'builder_fetch', 'connection_telegram',
		'connection_discord', 'push', 'moderator_agreement', 'career_import', 'account_action'
	)),
	version TEXT NOT NULL,
	action TEXT NOT NULL CHECK (action IN ('given', 'withdrawn')),
	method TEXT,
	ip_hash TEXT,
	ua_hash TEXT,
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER))
) STRICT;
CREATE INDEX consents_user_type ON consents (user_id, type, created_at);
CREATE TRIGGER consents_no_update BEFORE UPDATE ON consents
BEGIN SELECT RAISE(ABORT, 'consents is append-only'); END;
CREATE TRIGGER consents_no_delete BEFORE DELETE ON consents
BEGIN SELECT RAISE(ABORT, 'consents is append-only'); END;

CREATE TABLE parent_consent_requests (
	id TEXT PRIMARY KEY,
	teen_user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	parent_email_enc TEXT NOT NULL,
	token_hash TEXT NOT NULL,
	expires_at INTEGER NOT NULL,
	used_at INTEGER,
	outcome TEXT CHECK (outcome IN ('approved', 'declined', 'expired')),
	method TEXT,
	verified_at INTEGER,
	resend_count INTEGER NOT NULL DEFAULT 0,
	resend_day TEXT,
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER))
) STRICT;
CREATE UNIQUE INDEX parent_consent_token ON parent_consent_requests (token_hash);
CREATE INDEX parent_consent_teen ON parent_consent_requests (teen_user_id);

CREATE TABLE handle_history (
	old_handle TEXT PRIMARY KEY COLLATE NOCASE,
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	released_at INTEGER NOT NULL,
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER))
) STRICT;

-- ───────────────────────────── Content ─────────────────────────────

CREATE TABLE communities (
	id TEXT PRIMARY KEY,
	slug TEXT NOT NULL COLLATE NOCASE,
	name TEXT NOT NULL,
	one_liner TEXT,
	description TEXT,
	category TEXT,
	banner TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(banner)),
	owner_id TEXT REFERENCES users (id) ON DELETE SET NULL,
	is_official INTEGER NOT NULL DEFAULT 0 CHECK (is_official IN (0, 1)),
	allow_mature INTEGER NOT NULL DEFAULT 0 CHECK (allow_mature IN (0, 1)),
	allowed_flairs TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(allowed_flairs)),
	member_count INTEGER NOT NULL DEFAULT 0,
	archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1)),
	archived_at INTEGER,
	last_post_at INTEGER,
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER))
) STRICT;
CREATE UNIQUE INDEX communities_slug ON communities (slug);
CREATE INDEX communities_activity ON communities (archived, last_post_at);

CREATE TABLE hubs (
	id TEXT PRIMARY KEY,
	slug TEXT NOT NULL COLLATE NOCASE,
	owner_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	name TEXT NOT NULL,
	description TEXT,
	archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1)),
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER))
) STRICT;
CREATE UNIQUE INDEX hubs_slug ON hubs (slug);
CREATE INDEX hubs_owner ON hubs (owner_id);

CREATE TABLE news_sources (
	id TEXT PRIMARY KEY,
	name TEXT NOT NULL,
	url TEXT NOT NULL,
	tier TEXT NOT NULL CHECK (tier IN ('A', 'B')),
	licence TEXT NOT NULL,
	topic TEXT NOT NULL,
	weight REAL NOT NULL DEFAULT 1.0,
	enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
	last_fetch_status TEXT,
	last_fetch_at INTEGER,
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER))
) STRICT;

CREATE TABLE news_items (
	seq INTEGER PRIMARY KEY, -- stable rowid for news_fts
	id TEXT NOT NULL UNIQUE,
	source_id TEXT NOT NULL REFERENCES news_sources (id),
	url TEXT NOT NULL,
	url_hash TEXT NOT NULL,
	title TEXT NOT NULL,
	excerpt TEXT,
	ai_brief TEXT,
	body TEXT, -- Tier A only
	topics TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(topics)),
	published_at INTEGER NOT NULL,
	discussion_count INTEGER NOT NULL DEFAULT 0,
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER))
) STRICT;
CREATE UNIQUE INDEX news_items_url ON news_items (url_hash);
CREATE INDEX news_items_published ON news_items (published_at);
CREATE INDEX news_items_discussed ON news_items (discussion_count, published_at);

CREATE TABLE posts (
	seq INTEGER PRIMARY KEY, -- stable rowid for posts_fts
	id TEXT NOT NULL UNIQUE,
	author_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	type TEXT NOT NULL CHECK (type IN ('post', 'discussion', 'devlog', 'build')),
	title TEXT,
	body TEXT NOT NULL DEFAULT '',
	body_masked TEXT NOT NULL DEFAULT '',
	body_html TEXT NOT NULL DEFAULT '',        -- rendered + sanitised at write time
	body_html_masked TEXT NOT NULL DEFAULT '', -- same, with swears masked
	flair TEXT NOT NULL CHECK (flair IN (
		'show_and_tell', 'devlog', 'engineering', 'design', 'ai_workflow', 'discussion', 'ask', 'news'
	)),
	community_id TEXT REFERENCES communities (id) ON DELETE SET NULL,
	also_main INTEGER NOT NULL DEFAULT 1 CHECK (also_main IN (0, 1)),
	hub_id TEXT REFERENCES hubs (id) ON DELETE SET NULL,
	news_item_id TEXT REFERENCES news_items (id) ON DELETE SET NULL,
	link_url TEXT,
	is_mature INTEGER NOT NULL DEFAULT 0 CHECK (is_mature IN (0, 1)),
	ai_assisted INTEGER NOT NULL DEFAULT 0 CHECK (ai_assisted IN (0, 1)),
	feedback_mode TEXT CHECK (feedback_mode IN ('roast_my_build', 'feedback_welcome', 'just_sharing')),
	status TEXT NOT NULL DEFAULT 'live' CHECK (status IN ('live', 'held', 'removed', 'deleted')),
	is_locked INTEGER NOT NULL DEFAULT 0 CHECK (is_locked IN (0, 1)),
	pinned_comment_id TEXT,
	score REAL NOT NULL DEFAULT 0,
	hot_score REAL NOT NULL DEFAULT 0,  -- recomputed hourly by GitHub Actions
	last_activity_at INTEGER NOT NULL,
	comment_count INTEGER NOT NULL DEFAULT 0,
	edited_at INTEGER,
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER))
) STRICT;
CREATE INDEX posts_status_created ON posts (status, created_at);
CREATE INDEX posts_status_flair_created ON posts (status, flair, created_at);
CREATE INDEX posts_status_hot ON posts (status, hot_score);
CREATE INDEX posts_type_status_activity ON posts (type, status, last_activity_at);
CREATE INDEX posts_community_created ON posts (community_id, created_at);
CREATE INDEX posts_author_created ON posts (author_id, created_at);
CREATE INDEX posts_hub ON posts (hub_id);
CREATE INDEX posts_news_item ON posts (news_item_id);

CREATE TABLE builds (
	seq INTEGER PRIMARY KEY, -- stable rowid for builds_fts
	post_id TEXT NOT NULL UNIQUE REFERENCES posts (id) ON DELETE CASCADE,
	name TEXT NOT NULL,
	one_liner TEXT NOT NULL CHECK (length(one_liner) <= 80),
	cover_key TEXT,
	build_status TEXT NOT NULL DEFAULT 'wip' CHECK (build_status IN ('idea', 'wip', 'launched')),
	links TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(links)),
	stack TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(stack)),
	build_score REAL NOT NULL DEFAULT 0,
	feedback_private INTEGER NOT NULL DEFAULT 0 CHECK (feedback_private IN (0, 1)),
	feedback_count INTEGER NOT NULL DEFAULT 0,
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER))
) STRICT;
CREATE INDEX builds_score ON builds (build_score);

-- Build version history, visible to the author (Editor › Editing).
CREATE TABLE post_revisions (
	id TEXT PRIMARY KEY,
	post_id TEXT NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
	title TEXT,
	body TEXT NOT NULL,
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER))
) STRICT;
CREATE INDEX post_revisions_post ON post_revisions (post_id, created_at);

CREATE TABLE collaborators (
	build_id TEXT NOT NULL REFERENCES builds (post_id) ON DELETE CASCADE,
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	confirmed INTEGER NOT NULL DEFAULT 0 CHECK (confirmed IN (0, 1)),
	left_at INTEGER,
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER))
) STRICT;
CREATE UNIQUE INDEX collaborators_build_user ON collaborators (build_id, user_id);
CREATE INDEX collaborators_user ON collaborators (user_id);

CREATE TABLE comments (
	id TEXT PRIMARY KEY,
	post_id TEXT NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
	parent_id TEXT REFERENCES comments (id) ON DELETE CASCADE,
	author_id TEXT REFERENCES users (id) ON DELETE SET NULL,
	body TEXT NOT NULL,
	body_masked TEXT NOT NULL,
	body_html TEXT NOT NULL DEFAULT '',
	body_html_masked TEXT NOT NULL DEFAULT '',
	depth INTEGER NOT NULL DEFAULT 0 CHECK (depth BETWEEN 0 AND 2),
	status TEXT NOT NULL DEFAULT 'live' CHECK (status IN ('live', 'held', 'removed', 'deleted')),
	score REAL NOT NULL DEFAULT 0,
	edited_at INTEGER,
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER))
) STRICT;
CREATE INDEX comments_post_created ON comments (post_id, created_at);
CREATE INDEX comments_parent ON comments (parent_id);
CREATE INDEX comments_author_created ON comments (author_id, created_at);

CREATE TABLE votes (
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	target_type TEXT NOT NULL CHECK (target_type IN ('post', 'comment')),
	target_id TEXT NOT NULL,
	target_author_id TEXT NOT NULL,
	value INTEGER NOT NULL CHECK (value IN (1, -1)),
	weight REAL NOT NULL,
	-- Ask downvotes only (spec › Downvote rules)
	reason TEXT CHECK (reason IS NULL OR reason IN ('unclear_question', 'already_answered', 'not_enough_detail', 'off_topic')),
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER)),
	CHECK (reason IS NULL OR value = -1)
) STRICT;
CREATE UNIQUE INDEX votes_user_target ON votes (user_id, target_type, target_id);
CREATE INDEX votes_downvote_limit ON votes (target_author_id, user_id, created_at);
CREATE INDEX votes_target ON votes (target_type, target_id);

CREATE TABLE feedback (
	id TEXT PRIMARY KEY,
	build_id TEXT NOT NULL REFERENCES builds (post_id) ON DELETE CASCADE,
	reviewer_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	idea INTEGER NOT NULL CHECK (idea BETWEEN 1 AND 5),
	design INTEGER NOT NULL CHECK (design BETWEEN 1 AND 5),
	execution INTEGER NOT NULL CHECK (execution BETWEEN 1 AND 5),
	usefulness INTEGER NOT NULL CHECK (usefulness BETWEEN 1 AND 5),
	would_use TEXT NOT NULL CHECK (would_use IN ('yes', 'maybe', 'no')),
	works TEXT CHECK (works IS NULL OR length(works) >= 40),
	change TEXT CHECK (change IS NULL OR length(change) >= 40),
	screenshot_key TEXT,
	is_full INTEGER NOT NULL DEFAULT 0 CHECK (is_full IN (0, 1)),
	helpful_at INTEGER,
	author_reply TEXT,
	build_version_at INTEGER, -- "Given on an earlier version"
	edited_at INTEGER,
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER)),
	CHECK (is_full = 0 OR (works IS NOT NULL AND change IS NOT NULL))
) STRICT;
CREATE UNIQUE INDEX feedback_build_reviewer ON feedback (build_id, reviewer_id);
CREATE INDEX feedback_build_created ON feedback (build_id, created_at);
CREATE INDEX feedback_reviewer_created ON feedback (reviewer_id, created_at);

CREATE TABLE follows (
	follower_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	followee_type TEXT NOT NULL CHECK (followee_type IN ('user', 'hub', 'community')),
	followee_id TEXT NOT NULL,
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER))
) STRICT;
CREATE UNIQUE INDEX follows_unique ON follows (follower_id, followee_type, followee_id);
CREATE INDEX follows_followee ON follows (followee_type, followee_id);

-- ───────────────────────────── Communities ─────────────────────────────

CREATE TABLE community_members (
	community_id TEXT NOT NULL REFERENCES communities (id) ON DELETE CASCADE,
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	notify_level TEXT NOT NULL DEFAULT 'highlights' CHECK (notify_level IN ('all', 'highlights', 'off')),
	muted INTEGER NOT NULL DEFAULT 0 CHECK (muted IN (0, 1)),
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER)),
	PRIMARY KEY (community_id, user_id)
) STRICT;
CREATE INDEX community_members_user ON community_members (user_id);

CREATE TABLE community_mods (
	community_id TEXT NOT NULL REFERENCES communities (id) ON DELETE CASCADE,
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	is_owner INTEGER NOT NULL DEFAULT 0 CHECK (is_owner IN (0, 1)),
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER)),
	PRIMARY KEY (community_id, user_id)
) STRICT;
CREATE INDEX community_mods_user ON community_mods (user_id);

CREATE TABLE community_rules (
	id TEXT PRIMARY KEY,
	community_id TEXT NOT NULL REFERENCES communities (id) ON DELETE CASCADE,
	position INTEGER NOT NULL CHECK (position BETWEEN 1 AND 10),
	title TEXT NOT NULL,
	text TEXT NOT NULL,
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER))
) STRICT;
CREATE INDEX community_rules_community ON community_rules (community_id, position);

CREATE TABLE community_bans (
	community_id TEXT NOT NULL REFERENCES communities (id) ON DELETE CASCADE,
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	reason TEXT NOT NULL,
	banned_by TEXT REFERENCES users (id) ON DELETE SET NULL,
	expires_at INTEGER,
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER)),
	PRIMARY KEY (community_id, user_id)
) STRICT;
CREATE INDEX community_bans_community ON community_bans (community_id);

-- ───────────────────────────── Portfolio ─────────────────────────────

CREATE TABLE marks (
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	mark TEXT NOT NULL CHECK (mark IN (
		'first_ship', 'five_ships', 'ten_ships', 'ship_friday_top5',
		'helpful_critic', 'mentor', 'community_founder', 'early_member'
	)),
	earned_at INTEGER NOT NULL,
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER)),
	PRIMARY KEY (user_id, mark)
) STRICT;

CREATE TABLE ship_friday (
	week TEXT NOT NULL, -- ISO week in IST, e.g. 2027-W12
	build_id TEXT NOT NULL REFERENCES builds (post_id) ON DELETE CASCADE,
	final_score REAL,
	rank INTEGER,
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER)),
	PRIMARY KEY (week, build_id)
) STRICT;
CREATE INDEX ship_friday_week_rank ON ship_friday (week, rank);

CREATE TABLE career_entries (
	id TEXT PRIMARY KEY,
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	kind TEXT NOT NULL CHECK (kind IN (
		'experience', 'education', 'certification', 'volunteering', 'award', 'language', 'skill', 'course'
	)),
	title TEXT NOT NULL,
	organisation TEXT,
	details TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(details)),
	start_month TEXT CHECK (start_month IS NULL OR start_month GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
	end_month TEXT CHECK (end_month IS NULL OR end_month GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
	is_current INTEGER NOT NULL DEFAULT 0 CHECK (is_current IN (0, 1)),
	description TEXT CHECK (description IS NULL OR length(description) <= 2000),
	visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'members', 'only_me')),
	show_in_header INTEGER NOT NULL DEFAULT 0 CHECK (show_in_header IN (0, 1)),
	source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'linkedin_import')),
	import_hash TEXT,
	verified_domain TEXT,
	verified_at INTEGER,
	email_hash TEXT,
	sort_order INTEGER NOT NULL DEFAULT 0,
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER)),
	updated_at INTEGER,
	CHECK (is_current = 0 OR end_month IS NULL),
	CHECK (end_month IS NULL OR start_month IS NULL OR end_month >= start_month)
) STRICT;
CREATE INDEX career_entries_user ON career_entries (user_id, kind, sort_order);
CREATE INDEX career_entries_org ON career_entries (organisation COLLATE NOCASE);

CREATE TABLE career_entry_builds (
	entry_id TEXT NOT NULL REFERENCES career_entries (id) ON DELETE CASCADE,
	build_id TEXT NOT NULL REFERENCES builds (post_id) ON DELETE CASCADE,
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER)),
	PRIMARY KEY (entry_id, build_id)
) STRICT;
CREATE INDEX career_entry_builds_build ON career_entry_builds (build_id);

-- ───────────────────────────── News personalisation ─────────────────────────────

CREATE TABLE interests (
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	topic TEXT NOT NULL CHECK (topic IN (
		'ai', 'web', 'mobile', 'security', 'open_source', 'design', 'game_dev',
		'hardware', 'research', 'startups', 'india_tech'
	)),
	weight REAL NOT NULL DEFAULT 1.0,
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER)),
	PRIMARY KEY (user_id, topic)
) STRICT;

-- ───────────────────────────── Media ─────────────────────────────

CREATE TABLE media (
	sha256 TEXT PRIMARY KEY,
	r2_key TEXT NOT NULL,
	uploader_id TEXT REFERENCES users (id) ON DELETE SET NULL,
	mime TEXT NOT NULL CHECK (mime IN ('image/webp', 'image/png', 'image/jpeg')),
	bytes INTEGER NOT NULL CHECK (bytes <= 204800),
	ai_generated INTEGER NOT NULL DEFAULT 0 CHECK (ai_generated IN (0, 1)),
	ref_count INTEGER NOT NULL DEFAULT 0,
	width INTEGER NOT NULL,
	height INTEGER NOT NULL,
	thumbhash TEXT,
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER))
) STRICT;
CREATE INDEX media_uploader ON media (uploader_id);

-- ───────────────────────────── Notifications ─────────────────────────────

CREATE TABLE notifications (
	id TEXT PRIMARY KEY,
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	type TEXT NOT NULL,
	actor_id TEXT REFERENCES users (id) ON DELETE SET NULL,
	target TEXT NOT NULL,
	group_key TEXT,
	grouped_count INTEGER NOT NULL DEFAULT 1,
	read_at INTEGER,
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER))
) STRICT;
CREATE INDEX notifications_user_created ON notifications (user_id, created_at);
CREATE INDEX notifications_user_group ON notifications (user_id, group_key);
CREATE INDEX notifications_created ON notifications (created_at); -- 30-day cleanup

CREATE TABLE notify_outbox (
	id TEXT PRIMARY KEY,
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	channel TEXT NOT NULL CHECK (channel IN ('push', 'telegram', 'discord')),
	payload TEXT NOT NULL CHECK (json_valid(payload)),
	send_after INTEGER NOT NULL,
	attempts INTEGER NOT NULL DEFAULT 0,
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER))
) STRICT;
CREATE INDEX notify_outbox_send_after ON notify_outbox (send_after);

-- Account, security and legal email only. Until the domain is bought every row is
-- provider 'dev_outbox' and nothing leaves Cleed (build-spec › Notifications).
CREATE TABLE email_outbox (
	id TEXT PRIMARY KEY,
	user_id TEXT REFERENCES users (id) ON DELETE SET NULL,
	to_email_enc TEXT NOT NULL,
	template TEXT NOT NULL,
	subject TEXT NOT NULL,
	body TEXT NOT NULL,
	provider TEXT NOT NULL DEFAULT 'dev_outbox' CHECK (provider IN ('dev_outbox', 'resend', 'brevo')),
	status TEXT NOT NULL DEFAULT 'logged' CHECK (status IN ('logged', 'queued', 'sent', 'failed')),
	sent_at INTEGER,
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER))
) STRICT;
CREATE INDEX email_outbox_created ON email_outbox (created_at);

CREATE TABLE push_subscriptions (
	id TEXT PRIMARY KEY,
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	endpoint TEXT NOT NULL,
	p256dh TEXT NOT NULL,
	auth TEXT NOT NULL,
	ua TEXT,
	last_ok INTEGER,
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER))
) STRICT;
CREATE UNIQUE INDEX push_subscriptions_endpoint ON push_subscriptions (endpoint);
CREATE INDEX push_subscriptions_user ON push_subscriptions (user_id);

CREATE TABLE connections (
	id TEXT PRIMARY KEY,
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	kind TEXT NOT NULL CHECK (kind IN ('telegram', 'discord')),
	target_enc TEXT, -- Telegram chat ID or Discord webhook URL
	link_code_hash TEXT,
	active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
	failures INTEGER NOT NULL DEFAULT 0,
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER))
) STRICT;
CREATE INDEX connections_user ON connections (user_id);
CREATE UNIQUE INDEX connections_link_code ON connections (link_code_hash);

-- ───────────────────────────── Moderation and legal ─────────────────────────────

CREATE TABLE reports (
	id TEXT PRIMARY KEY,
	reporter_id TEXT REFERENCES users (id) ON DELETE SET NULL,
	target TEXT NOT NULL, -- '<type>:<id>', e.g. post:01H…
	reason TEXT NOT NULL,
	note TEXT,
	weight REAL NOT NULL DEFAULT 1.0,
	status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'actioned', 'dismissed')),
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER))
) STRICT;
CREATE INDEX reports_status_created ON reports (status, created_at);
CREATE INDEX reports_target ON reports (target);

CREATE TABLE ai_labels (
	id TEXT PRIMARY KEY,
	target TEXT NOT NULL,
	model TEXT NOT NULL,
	rubric_version TEXT,
	labels TEXT NOT NULL CHECK (json_valid(labels)),
	confidence REAL,
	reason TEXT,
	needs_human INTEGER NOT NULL DEFAULT 0 CHECK (needs_human IN (0, 1)),
	overturned INTEGER NOT NULL DEFAULT 0 CHECK (overturned IN (0, 1)),
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER))
) STRICT;
CREATE INDEX ai_labels_target ON ai_labels (target);

-- Append-only: only appeal_status may change after insert.
CREATE TABLE moderation_actions (
	id TEXT PRIMARY KEY,
	actor_id TEXT, -- no FK: the log outlives accounts
	community_id TEXT,
	target TEXT NOT NULL,
	action TEXT NOT NULL,
	rule TEXT,
	reason TEXT NOT NULL,
	ai_flagged INTEGER NOT NULL DEFAULT 0 CHECK (ai_flagged IN (0, 1)),
	appeal_status TEXT CHECK (appeal_status IN ('pending', 'upheld', 'overturned')),
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER))
) STRICT;
CREATE INDEX moderation_actions_created ON moderation_actions (created_at);
CREATE INDEX moderation_actions_community ON moderation_actions (community_id, created_at);
CREATE INDEX moderation_actions_target ON moderation_actions (target);
CREATE TRIGGER moderation_actions_no_delete BEFORE DELETE ON moderation_actions
BEGIN SELECT RAISE(ABORT, 'moderation_actions is append-only'); END;
CREATE TRIGGER moderation_actions_only_appeal BEFORE UPDATE ON moderation_actions
WHEN NEW.id IS NOT OLD.id OR NEW.actor_id IS NOT OLD.actor_id OR NEW.target IS NOT OLD.target
	OR NEW.action IS NOT OLD.action OR NEW.rule IS NOT OLD.rule OR NEW.reason IS NOT OLD.reason
	OR NEW.ai_flagged IS NOT OLD.ai_flagged OR NEW.community_id IS NOT OLD.community_id
	OR NEW.created_at IS NOT OLD.created_at
BEGIN SELECT RAISE(ABORT, 'moderation_actions is append-only'); END;

CREATE TABLE appeals (
	id TEXT PRIMARY KEY,
	action_id TEXT NOT NULL REFERENCES moderation_actions (id),
	user_id TEXT REFERENCES users (id) ON DELETE SET NULL,
	text TEXT NOT NULL CHECK (length(text) <= 1000),
	link TEXT,
	status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'upheld', 'overturned')),
	decided_by TEXT,
	decided_at INTEGER,
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER))
) STRICT;
CREATE UNIQUE INDEX appeals_action ON appeals (action_id);
CREATE INDEX appeals_status ON appeals (status, created_at);

CREATE TABLE strikes (
	id TEXT PRIMARY KEY,
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	action_id TEXT NOT NULL REFERENCES moderation_actions (id),
	expires_at INTEGER NOT NULL,
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER))
) STRICT;
CREATE INDEX strikes_user_expires ON strikes (user_id, expires_at);

CREATE TABLE ban_fingerprints (
	hmac TEXT PRIMARY KEY,
	kind TEXT NOT NULL,
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER))
) STRICT;

CREATE TABLE grievances (
	id TEXT PRIMARY KEY,
	type TEXT NOT NULL CHECK (type IN (
		'general', 'prohibited_content', 'intimate_or_impersonation', 'copyright', 'court_or_government',
		'information_request', 'cert_in_incident'
	)),
	complainant_name TEXT,
	complainant_email_enc TEXT,
	target_url TEXT,
	description TEXT,
	details TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(details)),
	received_at INTEGER NOT NULL,
	ack_at INTEGER,
	resolved_at INTEGER,
	deadline INTEGER NOT NULL,
	log TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(log)),
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER))
) STRICT;
CREATE INDEX grievances_deadline ON grievances (deadline);

-- Daily usage and funnel counters, e.g. ai_neurons:2027-03-01, signup_completed:2027-03-01
CREATE TABLE counters (
	key TEXT PRIMARY KEY,
	value INTEGER NOT NULL DEFAULT 0,
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER))
) STRICT;

-- ───────────────────────────── Personal lists ─────────────────────────────

CREATE TABLE bookmark_folders (
	id TEXT PRIMARY KEY,
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	name TEXT NOT NULL,
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER))
) STRICT;
CREATE INDEX bookmark_folders_user ON bookmark_folders (user_id);

CREATE TABLE bookmarks (
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	target TEXT NOT NULL, -- post:<id> or news:<id>
	folder_id TEXT REFERENCES bookmark_folders (id) ON DELETE SET NULL,
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER)),
	PRIMARY KEY (user_id, target)
) STRICT;
CREATE INDEX bookmarks_user_created ON bookmarks (user_id, created_at);

CREATE TABLE blocks (
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	blocked_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER)),
	PRIMARY KEY (user_id, blocked_id)
) STRICT;
CREATE INDEX blocks_blocked ON blocks (blocked_id);

-- kind 'mute' = Mute user; 'hide_comments' = Hide this user's comments on my posts
CREATE TABLE mutes (
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	muted_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	kind TEXT NOT NULL DEFAULT 'mute' CHECK (kind IN ('mute', 'hide_comments')),
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER)),
	PRIMARY KEY (user_id, muted_id, kind)
) STRICT;

CREATE TABLE muted_words (
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	word TEXT NOT NULL COLLATE NOCASE,
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER)),
	PRIMARY KEY (user_id, word)
) STRICT;

-- ───────────────────────────── Full-text search (FTS5) ─────────────────────────────
-- External-content FTS tables kept in sync by triggers, one per searchable kind,
-- keyed on each table's INTEGER PRIMARY KEY (seq) so rowids never change and
-- updates and deletes hit a rowid instead of scanning.

CREATE VIRTUAL TABLE posts_fts USING fts5(
	title, body_masked, content = 'posts', content_rowid = 'seq',
	tokenize = 'unicode61 remove_diacritics 2'
);
CREATE TRIGGER posts_fts_ai AFTER INSERT ON posts BEGIN
	INSERT INTO posts_fts (rowid, title, body_masked) VALUES (NEW.rowid, NEW.title, NEW.body_masked);
END;
CREATE TRIGGER posts_fts_ad AFTER DELETE ON posts BEGIN
	INSERT INTO posts_fts (posts_fts, rowid, title, body_masked)
	VALUES ('delete', OLD.rowid, OLD.title, OLD.body_masked);
END;
CREATE TRIGGER posts_fts_au AFTER UPDATE OF title, body_masked ON posts BEGIN
	INSERT INTO posts_fts (posts_fts, rowid, title, body_masked)
	VALUES ('delete', OLD.rowid, OLD.title, OLD.body_masked);
	INSERT INTO posts_fts (rowid, title, body_masked) VALUES (NEW.rowid, NEW.title, NEW.body_masked);
END;

CREATE VIRTUAL TABLE builds_fts USING fts5(
	name, one_liner, content = 'builds', content_rowid = 'seq',
	tokenize = 'unicode61 remove_diacritics 2'
);
CREATE TRIGGER builds_fts_ai AFTER INSERT ON builds BEGIN
	INSERT INTO builds_fts (rowid, name, one_liner) VALUES (NEW.rowid, NEW.name, NEW.one_liner);
END;
CREATE TRIGGER builds_fts_ad AFTER DELETE ON builds BEGIN
	INSERT INTO builds_fts (builds_fts, rowid, name, one_liner)
	VALUES ('delete', OLD.rowid, OLD.name, OLD.one_liner);
END;
CREATE TRIGGER builds_fts_au AFTER UPDATE OF name, one_liner ON builds BEGIN
	INSERT INTO builds_fts (builds_fts, rowid, name, one_liner)
	VALUES ('delete', OLD.rowid, OLD.name, OLD.one_liner);
	INSERT INTO builds_fts (rowid, name, one_liner) VALUES (NEW.rowid, NEW.name, NEW.one_liner);
END;

CREATE VIRTUAL TABLE users_fts USING fts5(
	handle, display_name, content = 'users', content_rowid = 'seq',
	tokenize = 'unicode61 remove_diacritics 2'
);
CREATE TRIGGER users_fts_ai AFTER INSERT ON users BEGIN
	INSERT INTO users_fts (rowid, handle, display_name) VALUES (NEW.rowid, NEW.handle, NEW.display_name);
END;
CREATE TRIGGER users_fts_ad AFTER DELETE ON users BEGIN
	INSERT INTO users_fts (users_fts, rowid, handle, display_name)
	VALUES ('delete', OLD.rowid, OLD.handle, OLD.display_name);
END;
CREATE TRIGGER users_fts_au AFTER UPDATE OF handle, display_name ON users BEGIN
	INSERT INTO users_fts (users_fts, rowid, handle, display_name)
	VALUES ('delete', OLD.rowid, OLD.handle, OLD.display_name);
	INSERT INTO users_fts (rowid, handle, display_name) VALUES (NEW.rowid, NEW.handle, NEW.display_name);
END;

CREATE VIRTUAL TABLE news_fts USING fts5(
	title, excerpt, content = 'news_items', content_rowid = 'seq',
	tokenize = 'unicode61 remove_diacritics 2'
);
CREATE TRIGGER news_fts_ai AFTER INSERT ON news_items BEGIN
	INSERT INTO news_fts (rowid, title, excerpt) VALUES (NEW.rowid, NEW.title, NEW.excerpt);
END;
CREATE TRIGGER news_fts_ad AFTER DELETE ON news_items BEGIN
	INSERT INTO news_fts (news_fts, rowid, title, excerpt)
	VALUES ('delete', OLD.rowid, OLD.title, OLD.excerpt);
END;
CREATE TRIGGER news_fts_au AFTER UPDATE OF title, excerpt ON news_items BEGIN
	INSERT INTO news_fts (news_fts, rowid, title, excerpt)
	VALUES ('delete', OLD.rowid, OLD.title, OLD.excerpt);
	INSERT INTO news_fts (rowid, title, excerpt) VALUES (NEW.rowid, NEW.title, NEW.excerpt);
END;
