-- Images on Backblaze B2 (private bucket, served by the Worker at the media host).
-- media_trash: keys of files to delete from storage. A key is queued (and its media row removed)
-- when nothing uses the image any more; a job deletes the files a few at a time and purges the
-- cache. Re-uploading the same bytes takes the key out of the queue again.
CREATE TABLE media_trash (
	r2_key TEXT PRIMARY KEY,
	sha256 TEXT NOT NULL,
	queued_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER))
) STRICT, WITHOUT ROWID;
CREATE INDEX media_trash_queued ON media_trash (queued_at);
CREATE INDEX media_trash_sha ON media_trash (sha256);

-- Lookups that decide whether an image is still used somewhere.
CREATE INDEX builds_cover_key ON builds (cover_key) WHERE cover_key IS NOT NULL;
CREATE INDEX users_avatar_key ON users (avatar_key) WHERE avatar_key IS NOT NULL;
CREATE INDEX discover_logo ON discover_listings (logo_key) WHERE logo_key IS NOT NULL;

-- Stored bytes and objects, kept up to date on every upload and delete (admin card, 8 GB pause).
INSERT OR REPLACE INTO counters (key, value) SELECT 'media_bytes', coalesce(sum(bytes), 0) FROM media;
INSERT OR REPLACE INTO counters (key, value) SELECT 'media_objects', count(*) FROM media;
