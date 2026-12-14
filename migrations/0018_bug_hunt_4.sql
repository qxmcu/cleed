-- Bug-hunt batch 4: moderation, appeals, admin, community mods, AI review.

-- One protected founder account (decided in chat, 14 Dec 2026). Only the founder adds or removes
-- admins, and no other admin can ban, suspend, mute, warn, demote or moderate the founder. The
-- earliest admin account is the founder. Triggers make the rule hold even if a code path forgets.
ALTER TABLE users ADD COLUMN is_founder INTEGER NOT NULL DEFAULT 0 CHECK (is_founder IN (0, 1));
CREATE UNIQUE INDEX users_one_founder ON users (is_founder) WHERE is_founder = 1;
UPDATE users SET is_founder = 1
 WHERE id = (SELECT id FROM users WHERE role = 'admin' ORDER BY created_at, id LIMIT 1);

CREATE TRIGGER users_founder_keeps_admin BEFORE UPDATE OF role ON users
	WHEN OLD.is_founder = 1 AND NEW.role != 'admin'
BEGIN
	SELECT RAISE(ABORT, 'founder_protected');
END;

CREATE TRIGGER users_founder_not_restricted BEFORE UPDATE OF status ON users
	WHEN OLD.is_founder = 1 AND NEW.status IN ('banned', 'cooloff')
BEGIN
	SELECT RAISE(ABORT, 'founder_protected');
END;

CREATE TRIGGER users_founder_flag_fixed BEFORE UPDATE OF is_founder ON users
	WHEN OLD.is_founder = 1 AND NEW.is_founder = 0
BEGIN
	SELECT RAISE(ABORT, 'founder_protected');
END;

CREATE TRIGGER users_founder_no_strikes BEFORE INSERT ON strikes
	WHEN (SELECT is_founder FROM users WHERE id = NEW.user_id) = 1
BEGIN
	SELECT RAISE(ABORT, 'founder_protected');
END;

-- The community mod queue: live posts in one community, newest first, paged by id (6·L9).
CREATE INDEX posts_community_queue ON posts (community_id, community_hidden, id) WHERE status = 'live';
