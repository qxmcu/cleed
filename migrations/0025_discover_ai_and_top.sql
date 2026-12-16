-- Discover builds as the product leaderboard (build-spec › Discover builds).
-- The AI listing check gives each listing an estimate, 1–10, shown beside it as "AI estimate".
-- Ranking stays with people's upvotes. NULL when the AI was unavailable at the last save.
ALTER TABLE discover_listings ADD COLUMN ai_score INTEGER CHECK (ai_score IS NULL OR ai_score BETWEEN 1 AND 10);
ALTER TABLE discover_listings ADD COLUMN ai_reason TEXT CHECK (ai_reason IS NULL OR length(ai_reason) <= 200);

-- Who holds a top-4 spot on each board right now, and since when. Boards: 'all', or
-- 'week:<YYYY-Www>' (IST weeks, like the This week tab). The hourly discover-top job keeps it.
CREATE TABLE discover_top_holders (
	board TEXT NOT NULL,
	post_id TEXT NOT NULL REFERENCES discover_listings (post_id) ON DELETE CASCADE,
	since INTEGER NOT NULL,
	PRIMARY KEY (board, post_id)
) STRICT, WITHOUT ROWID;

-- A top-4 spot held for 24 hours earns a README badge for good (it goes with the listing).
CREATE TABLE discover_badges (
	post_id TEXT NOT NULL REFERENCES discover_listings (post_id) ON DELETE CASCADE,
	board TEXT NOT NULL,
	earned_at INTEGER NOT NULL,
	PRIMARY KEY (post_id, board)
) STRICT, WITHOUT ROWID;
