-- Cleed migration 0003: fail-open human check on a new account's first post.
-- Turnstile no longer guards sign-in (the OAuth provider is the bot check). It runs once, on
-- the first post. If the widget can't load (ad blockers block challenges.cloudflare.com), the
-- post is still accepted, held for review, and the account gets the stricter new-account limits.

-- NULL: not checked yet; 'passed': Turnstile token verified; 'unverified': no valid token.
ALTER TABLE users ADD COLUMN human_check TEXT CHECK (human_check IN ('passed', 'unverified'));

-- Why a held post is waiting, for the review queue.
ALTER TABLE posts ADD COLUMN held_reason TEXT CHECK (held_reason IN ('builder_queue', 'human_check'));

-- Accounts that already posted got through the sign-in check, so they count as passed.
UPDATE users SET human_check = 'passed' WHERE post_count > 0 OR status = 'active';
UPDATE posts SET held_reason = 'builder_queue' WHERE status = 'held' AND type = 'build';
