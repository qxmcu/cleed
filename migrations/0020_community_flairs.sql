-- Community flairs and rule acceptance (Reddit-style, requested 14 Dec 2026).
-- Post flairs: each community keeps its own list (at least 2). Every new post in a community
-- picks one, next to the site-wide post flair. User flairs: mods add them and can make picking
-- one part of joining. When a community has rules, joining records that the member ticked them.

CREATE TABLE community_flairs (
	id TEXT PRIMARY KEY,
	community_id TEXT NOT NULL REFERENCES communities (id) ON DELETE CASCADE,
	kind TEXT NOT NULL CHECK (kind IN ('post', 'user')),
	name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 32),
	color TEXT NOT NULL DEFAULT 'neutral'
		CHECK (color IN ('neutral', 'terracotta', 'ochre', 'olive', 'dusty-blue', 'clay')),
	position INTEGER NOT NULL DEFAULT 0,
	created_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER))
) STRICT;
CREATE INDEX community_flairs_list ON community_flairs (community_id, kind, position);

ALTER TABLE communities ADD COLUMN user_flair_required INTEGER NOT NULL DEFAULT 0
	CHECK (user_flair_required IN (0, 1));

ALTER TABLE community_members ADD COLUMN user_flair_id TEXT
	REFERENCES community_flairs (id) ON DELETE SET NULL;
ALTER TABLE community_members ADD COLUMN rules_accepted_at INTEGER;

ALTER TABLE posts ADD COLUMN community_flair_id TEXT
	REFERENCES community_flairs (id) ON DELETE SET NULL;

-- The default post flairs every existing community starts with; mods can rename or delete them
-- as long as two remain.
INSERT INTO community_flairs (id, community_id, kind, name, color, position)
SELECT 'cf' || c.id || d.n, c.id, 'post', d.name, d.color, d.n
  FROM communities c
  JOIN (SELECT 1 AS n, 'Discussion' AS name, 'ochre' AS color
        UNION ALL SELECT 2, 'Question', 'olive'
        UNION ALL SELECT 3, 'Showcase', 'terracotta'
        UNION ALL SELECT 4, 'Resource', 'dusty-blue') d;
