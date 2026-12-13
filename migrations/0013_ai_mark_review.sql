-- "AI slop" label review: at 15 marks the label shows only to the author and moderators until
-- a moderator confirms it (then everyone sees it) or dismisses it (then nobody does).
ALTER TABLE posts ADD COLUMN ai_mark_state TEXT NOT NULL DEFAULT 'open'
	CHECK (ai_mark_state IN ('open', 'confirmed', 'dismissed'));
CREATE INDEX posts_ai_mark_pending ON posts (created_at, id)
	WHERE ai_mark_state = 'open' AND ai_marks >= 15;
