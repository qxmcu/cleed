-- Landing page "Built on Cleed": admins can feature a build or devlog there.
-- featured_at is the time it was featured (newest first); NULL means not featured.
ALTER TABLE posts ADD COLUMN featured_at INTEGER;
CREATE INDEX posts_featured ON posts (featured_at) WHERE featured_at IS NOT NULL;
