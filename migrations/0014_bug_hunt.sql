-- Bug hunt 14 Dec 2026, batch 1.
-- Pin to profile for posts (builds already pin through builds.featured_order).
ALTER TABLE users ADD COLUMN pinned_post_id TEXT;
-- Appeals reviewed by the moderator who made the original decision (one-admin period).
ALTER TABLE moderation_actions ADD COLUMN self_review INTEGER NOT NULL DEFAULT 0 CHECK (self_review IN (0, 1));
-- Who uploaded which image. Media is stored once per hash (whatever holds the bytes, R2 today or
-- D1 later), but every member who uploads the same bytes gets their own link, so ownership checks
-- no longer depend on who happened to upload first.
CREATE TABLE media_uploads (
	sha256 TEXT NOT NULL,
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER)),
	PRIMARY KEY (sha256, user_id)
) STRICT, WITHOUT ROWID;
CREATE INDEX media_uploads_user ON media_uploads (user_id);
INSERT OR IGNORE INTO media_uploads (sha256, user_id, created_at)
	SELECT sha256, uploader_id, created_at FROM media WHERE uploader_id IS NOT NULL;
-- The status an account had when its deletion was scheduled, restored by Cancel deletion.
ALTER TABLE users ADD COLUMN status_before_delete TEXT;
