-- Direct messages and Trusted colleagues. Message text is AES-GCM encrypted with DATA_KEY.
-- The live relay (typing, "new message" pings) is a Durable Object in the cleed-dm Worker;
-- it never sees message text.

-- New consent types: the DM checkpoint and a parent's Trusted colleague approval.
CREATE TABLE consents_new (
	id TEXT PRIMARY KEY,
	user_id TEXT NOT NULL,
	type TEXT NOT NULL CHECK (type IN (
		'terms', 'privacy_core', 'age_declaration', 'personalisation', 'mature_content',
		'parent_consent', 'content_ack', 'builder_fetch', 'connection_telegram',
		'connection_discord', 'push', 'moderator_agreement', 'career_import', 'account_action',
		'dm_terms', 'trusted_parent'
	)),
	version TEXT NOT NULL,
	action TEXT NOT NULL CHECK (action IN ('given', 'withdrawn')),
	method TEXT,
	ip_hash TEXT,
	ua_hash TEXT,
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER))
) STRICT;
INSERT INTO consents_new SELECT id, user_id, type, version, action, method, ip_hash, ua_hash, created_at FROM consents;
DROP TRIGGER consents_no_update;
DROP TRIGGER consents_no_delete;
DROP TABLE consents;
ALTER TABLE consents_new RENAME TO consents;
CREATE INDEX consents_user_type ON consents (user_id, type, created_at);
CREATE TRIGGER consents_no_update BEFORE UPDATE ON consents
BEGIN SELECT RAISE(ABORT, 'consents is append-only'); END;
CREATE TRIGGER consents_no_delete BEFORE DELETE ON consents
BEGIN SELECT RAISE(ABORT, 'consents is append-only'); END;

-- One conversation per pair of people (pair_key = the two user ids, sorted, joined by ':').
CREATE TABLE dm_conversations (
	id TEXT PRIMARY KEY,
	pair_key TEXT NOT NULL UNIQUE,
	requester_id TEXT REFERENCES users (id) ON DELETE SET NULL,
	state TEXT NOT NULL CHECK (state IN ('request', 'active', 'declined', 'closed')),
	-- 'none' | 'teen' (both under 18) | 'mixed' (a teen and an adult, Trusted colleague only)
	teen TEXT NOT NULL DEFAULT 'none' CHECK (teen IN ('none', 'teen', 'mixed')),
	trusted_id TEXT,
	last_seq INTEGER NOT NULL DEFAULT 0,
	version INTEGER NOT NULL DEFAULT 0,
	last_message_at INTEGER,
	created_at INTEGER NOT NULL
) STRICT;
CREATE INDEX dm_conversations_requester ON dm_conversations (requester_id, created_at);

-- folder: 'inbox' (chats, and requests I sent), 'requests' (a request waiting on me), 'hidden'
-- (I deleted the conversation for me; it comes back with the next message).
CREATE TABLE dm_members (
	conversation_id TEXT NOT NULL REFERENCES dm_conversations (id) ON DELETE CASCADE,
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	folder TEXT NOT NULL CHECK (folder IN ('inbox', 'requests', 'hidden')),
	last_read_seq INTEGER NOT NULL DEFAULT 0,
	unread INTEGER NOT NULL DEFAULT 0,
	-- "Delete conversation for me": messages up to this seq are hidden for this member.
	cleared_seq INTEGER NOT NULL DEFAULT 0,
	cleared_at INTEGER,
	muted INTEGER NOT NULL DEFAULT 0 CHECK (muted IN (0, 1)),
	last_message_at INTEGER NOT NULL,
	PRIMARY KEY (conversation_id, user_id)
) STRICT;
CREATE INDEX dm_members_folder ON dm_members (user_id, folder, last_message_at, conversation_id);
CREATE INDEX dm_members_unread ON dm_members (user_id, folder) WHERE unread > 0;

CREATE TABLE dm_messages (
	id TEXT PRIMARY KEY,
	conversation_id TEXT NOT NULL REFERENCES dm_conversations (id) ON DELETE CASCADE,
	seq INTEGER NOT NULL,
	sender_id TEXT REFERENCES users (id) ON DELETE SET NULL,
	kind TEXT NOT NULL CHECK (kind IN ('text', 'image', 'system')),
	body_enc TEXT,
	reply_to TEXT,
	media_sha TEXT,
	media_alt TEXT,
	link_meta TEXT CHECK (link_meta IS NULL OR json_valid(link_meta)),
	edited_at INTEGER,
	deleted_at INTEGER,
	version INTEGER NOT NULL DEFAULT 0,
	created_at INTEGER NOT NULL
) STRICT;
CREATE UNIQUE INDEX dm_messages_seq ON dm_messages (conversation_id, seq);
CREATE INDEX dm_messages_version ON dm_messages (conversation_id, version);
CREATE INDEX dm_messages_deleted ON dm_messages (deleted_at) WHERE deleted_at IS NOT NULL;

-- "Delete for me" on one message.
CREATE TABLE dm_hidden (
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	message_id TEXT NOT NULL REFERENCES dm_messages (id) ON DELETE CASCADE,
	PRIMARY KEY (user_id, message_id)
) STRICT;

CREATE TABLE dm_reactions (
	message_id TEXT NOT NULL REFERENCES dm_messages (id) ON DELETE CASCADE,
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	emoji TEXT NOT NULL,
	PRIMARY KEY (message_id, user_id)
) STRICT;

-- A copy of the reported messages (and the ones before them) taken when a report is made,
-- so moderators can act even if the sender deletes them. Re-encrypted with DATA_KEY.
CREATE TABLE dm_report_evidence (
	report_id TEXT NOT NULL REFERENCES reports (id) ON DELETE CASCADE,
	message_id TEXT NOT NULL,
	sender_id TEXT,
	body_enc TEXT,
	kind TEXT NOT NULL,
	reported INTEGER NOT NULL CHECK (reported IN (0, 1)),
	created_at INTEGER NOT NULL,
	PRIMARY KEY (report_id, message_id)
) STRICT;

-- Trusted colleagues: created only by a teen's single-use invite.
CREATE TABLE trusted_invites (
	token_hash TEXT PRIMARY KEY,
	teen_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	expires_at INTEGER NOT NULL,
	used_at INTEGER,
	created_at INTEGER NOT NULL
) STRICT;
CREATE INDEX trusted_invites_teen ON trusted_invites (teen_id, created_at);

CREATE TABLE trusted_colleagues (
	id TEXT PRIMARY KEY,
	teen_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	other_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	status TEXT NOT NULL CHECK (status IN ('pending_parent', 'active', 'declined', 'removed')),
	parent_token_hash TEXT,
	parent_expires_at INTEGER,
	created_at INTEGER NOT NULL,
	activated_at INTEGER,
	removed_at INTEGER
) STRICT;
CREATE UNIQUE INDEX trusted_pair ON trusted_colleagues (teen_id, other_id)
	WHERE status IN ('pending_parent', 'active');
CREATE INDEX trusted_teen ON trusted_colleagues (teen_id, status);
CREATE INDEX trusted_other ON trusted_colleagues (other_id, status);
CREATE UNIQUE INDEX trusted_parent_token ON trusted_colleagues (parent_token_hash)
	WHERE parent_token_hash IS NOT NULL;

-- A parent's link to see (names only) and remove their teen's trusted colleagues.
CREATE TABLE trusted_parent_links (
	token_hash TEXT PRIMARY KEY,
	teen_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	expires_at INTEGER NOT NULL,
	created_at INTEGER NOT NULL
) STRICT;
CREATE INDEX trusted_parent_links_teen ON trusted_parent_links (teen_id, created_at);

-- Retention: the daily job finds conversations both people deleted 30+ days ago.
CREATE INDEX dm_members_cleared ON dm_members (cleared_at) WHERE cleared_at IS NOT NULL;
