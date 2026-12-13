-- Last run of each scheduled job, shown on the admin dashboard (one row per job, upserted).
CREATE TABLE job_runs (
	name TEXT PRIMARY KEY,
	last_run INTEGER NOT NULL,
	ok INTEGER NOT NULL CHECK (ok IN (0, 1)),
	status INTEGER NOT NULL,
	ms INTEGER NOT NULL,
	summary TEXT NOT NULL DEFAULT '',
	source TEXT NOT NULL DEFAULT 'unknown' CHECK (source IN ('cron', 'actions', 'unknown')),
	last_ok INTEGER,
	runs INTEGER NOT NULL DEFAULT 1
) STRICT;
