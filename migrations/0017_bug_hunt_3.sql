-- Bug-hunt batch 3.

-- /stack/:tag (build-spec › Routes): one row per build per stack tag, kept in step with
-- builds.stack by triggers, so the page reads an index instead of scanning every build's JSON.
CREATE TABLE build_stack (
	tag TEXT NOT NULL COLLATE NOCASE,
	post_id TEXT NOT NULL REFERENCES builds (post_id) ON DELETE CASCADE,
	created_at INTEGER NOT NULL,
	PRIMARY KEY (tag, post_id)
) STRICT, WITHOUT ROWID;
CREATE INDEX build_stack_tag_created ON build_stack (tag, created_at);
CREATE INDEX build_stack_post ON build_stack (post_id);

INSERT OR IGNORE INTO build_stack (tag, post_id, created_at)
	SELECT lower(j.value), b.post_id, b.created_at FROM builds b, json_each(b.stack) j
	 WHERE j.type = 'text' AND length(j.value) BETWEEN 1 AND 40;

CREATE TRIGGER build_stack_insert AFTER INSERT ON builds BEGIN
	INSERT OR IGNORE INTO build_stack (tag, post_id, created_at)
		SELECT lower(j.value), NEW.post_id, NEW.created_at FROM json_each(NEW.stack) j
		 WHERE j.type = 'text' AND length(j.value) BETWEEN 1 AND 40;
END;

CREATE TRIGGER build_stack_update AFTER UPDATE OF stack ON builds BEGIN
	DELETE FROM build_stack WHERE post_id = NEW.post_id;
	INSERT OR IGNORE INTO build_stack (tag, post_id, created_at)
		SELECT lower(j.value), NEW.post_id, NEW.created_at FROM json_each(NEW.stack) j
		 WHERE j.type = 'text' AND length(j.value) BETWEEN 1 AND 40;
END;
