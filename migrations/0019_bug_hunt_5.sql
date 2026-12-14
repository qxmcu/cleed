-- Bug-hunt batch 5 (docs/reviews/bug-hunt-2026-12-14.md, section 7): messages and groups.

-- 7·M3: the 5-a-day limit counts message requests only, not groups or mutual-follow chats, and a
-- reopened request counts on the day it was sent.
ALTER TABLE dm_conversations ADD COLUMN requested_at INTEGER;
UPDATE dm_conversations SET requested_at = created_at
 WHERE kind = 'direct' AND state IN ('request', 'declined');
CREATE INDEX dm_conversations_requested ON dm_conversations (requester_id, requested_at)
 WHERE requested_at IS NOT NULL;

-- 7·L2: the first message of the current request (a reopened chat starts a new request after
-- older messages), so the receiver sees the new request, not the old first two messages.
ALTER TABLE dm_conversations ADD COLUMN request_seq INTEGER NOT NULL DEFAULT 1;

-- 7·M6: the browser's id for each message it sends, so a retry after a lost response returns
-- the stored message instead of sending it twice.
ALTER TABLE dm_messages ADD COLUMN client_id TEXT;
CREATE UNIQUE INDEX dm_messages_client ON dm_messages (conversation_id, sender_id, client_id)
 WHERE client_id IS NOT NULL;

-- 7·M10: group messages and invites notify. A member is marked when a group message reaches
-- them after they had read everything (or 30 minutes after the last one that did), and when
-- they are invited. The group-notify job sends those, a few at a time.
ALTER TABLE dm_members ADD COLUMN notify_due INTEGER NOT NULL DEFAULT 0 CHECK (notify_due IN (0, 1));
CREATE INDEX dm_members_notify_due ON dm_members (notify_due) WHERE notify_due = 1;

-- 7·M7: people removed from a community-wide group can't join it again by themselves.
CREATE TABLE dm_group_bans (
	conversation_id TEXT NOT NULL REFERENCES dm_conversations (id) ON DELETE CASCADE,
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	created_at INTEGER NOT NULL,
	PRIMARY KEY (conversation_id, user_id)
) STRICT;

-- 7·L7: an email Resend didn't accept is queued and retried (up to 3 tries within a day)
-- instead of being dropped silently.
ALTER TABLE email_outbox ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0;
CREATE INDEX email_outbox_queued ON email_outbox (created_at) WHERE status = 'queued';
