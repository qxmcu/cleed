-- Cleed migration 0004: portfolios, feedback, career profile, Marks, Ship Friday and Builder
-- checks (Phase 3).

-- ───────────────────────────── Member counters ─────────────────────────────
-- Kept up to date on write so a profile never counts rows on read.
ALTER TABLE users ADD COLUMN build_count INTEGER NOT NULL DEFAULT 0;      -- live, listed builds
ALTER TABLE users ADD COLUMN feedback_given INTEGER NOT NULL DEFAULT 0;   -- reviews written
ALTER TABLE users ADD COLUMN feedback_helpful INTEGER NOT NULL DEFAULT 0; -- full reviews marked Helpful
-- Helpful full reviews not yet spent on the feedback queue (2 buy one queue slot).
ALTER TABLE users ADD COLUMN queue_credits INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN follower_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN following_count INTEGER NOT NULL DEFAULT 0;

UPDATE users SET
	build_count = (SELECT COUNT(*) FROM posts p WHERE p.author_id = users.id AND p.type = 'build'
	                 AND p.status = 'live' AND p.listed = 1),
	follower_count = (SELECT COUNT(*) FROM follows f WHERE f.followee_type = 'user' AND f.followee_id = users.id),
	following_count = (SELECT COUNT(*) FROM follows f WHERE f.follower_id = users.id AND f.followee_type = 'user');

-- ───────────────────────────── Builds and feedback ─────────────────────────────
-- Rating sums are stored ×4 (the sum of a review's four 1–5 ratings) so they stay integers.
ALTER TABLE builds ADD COLUMN rating_sum4 INTEGER NOT NULL DEFAULT 0;
ALTER TABLE builds ADD COLUMN rating_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE builds ADD COLUMN idea_sum INTEGER NOT NULL DEFAULT 0;
ALTER TABLE builds ADD COLUMN design_sum INTEGER NOT NULL DEFAULT 0;
ALTER TABLE builds ADD COLUMN execution_sum INTEGER NOT NULL DEFAULT 0;
ALTER TABLE builds ADD COLUMN usefulness_sum INTEGER NOT NULL DEFAULT 0;
ALTER TABLE builds ADD COLUMN would_yes INTEGER NOT NULL DEFAULT 0;
ALTER TABLE builds ADD COLUMN would_maybe INTEGER NOT NULL DEFAULT 0;
ALTER TABLE builds ADD COLUMN would_no INTEGER NOT NULL DEFAULT 0;
ALTER TABLE builds ADD COLUMN full_count INTEGER NOT NULL DEFAULT 0;
-- Featured on the author's profile: 1–6, lowest first; NULL = not featured.
ALTER TABLE builds ADD COLUMN featured_order INTEGER CHECK (featured_order IS NULL OR featured_order BETWEEN 1 AND 6);
-- In the feedback queue ("Needs feedback") since this time; NULL = not queued.
ALTER TABLE builds ADD COLUMN queued_at INTEGER;
CREATE INDEX builds_queued ON builds (queued_at) WHERE queued_at IS NOT NULL;

-- Lowest-rating sort and the rating filter on /b/:id/feedback.
CREATE INDEX feedback_build_rating ON feedback (build_id, (idea + design + execution + usefulness), created_at);
CREATE INDEX feedback_build_helpful ON feedback (build_id, COALESCE(helpful_at, 0), created_at);
CREATE INDEX feedback_reviewer_helpful ON feedback (reviewer_id, helpful_at);

-- Posts that link to a build ("Discussion" on the build page).
CREATE TABLE build_mentions (
	build_id TEXT NOT NULL REFERENCES builds (post_id) ON DELETE CASCADE,
	post_id TEXT NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
	created_at INTEGER NOT NULL,
	PRIMARY KEY (build_id, post_id)
) STRICT;
CREATE INDEX build_mentions_build_created ON build_mentions (build_id, created_at);

-- Hub timelines.
CREATE INDEX posts_hub_created ON posts (hub_id, created_at) WHERE hub_id IS NOT NULL;

-- ───────────────────────────── Ship Friday ─────────────────────────────
-- One build per member per week.
ALTER TABLE ship_friday ADD COLUMN user_id TEXT REFERENCES users (id) ON DELETE CASCADE;
CREATE UNIQUE INDEX ship_friday_week_user ON ship_friday (week, user_id);

-- ───────────────────────────── Career ─────────────────────────────
-- Pending work-email checks: only the domain and keyed hashes are stored.
CREATE TABLE career_verifications (
	entry_id TEXT PRIMARY KEY REFERENCES career_entries (id) ON DELETE CASCADE,
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	domain TEXT NOT NULL,
	email_hash TEXT NOT NULL,
	code_hash TEXT NOT NULL,
	attempts INTEGER NOT NULL DEFAULT 0,
	expires_at INTEGER NOT NULL,
	created_at INTEGER NOT NULL
) STRICT;

-- ───────────────────────────── Builder checks ─────────────────────────────
-- Bio-code (Behance, Dribbble, itch.io) and personal-site checks (Key user flow 4).
-- Bio codes are checked by GitHub Actions; site meta tags by the Worker's safe fetcher.
CREATE TABLE builder_checks (
	id TEXT PRIMARY KEY,
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	method TEXT NOT NULL CHECK (method IN ('behance', 'dribbble', 'itchio', 'site')),
	target_url TEXT NOT NULL,
	code TEXT NOT NULL,
	status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'passed', 'failed')),
	detail TEXT,
	checked_at INTEGER,
	created_at INTEGER NOT NULL
) STRICT;
CREATE INDEX builder_checks_user ON builder_checks (user_id, created_at);
CREATE INDEX builder_checks_status ON builder_checks (status, created_at);

-- ───────────────────────────── Repo sync ─────────────────────────────
-- Latest release seen per synced repo, so the release job drafts each devlog once.
CREATE TABLE repo_releases (
	build_id TEXT PRIMARY KEY REFERENCES builds (post_id) ON DELETE CASCADE,
	last_tag TEXT,
	checked_at INTEGER NOT NULL
) STRICT;
