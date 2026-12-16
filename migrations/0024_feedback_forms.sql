-- Feedback forms (build-spec › Feedback forms): a build's author writes their own questions,
-- shares a link anyone can answer, and can turn the answers into an AI report that follows a
-- fixed template. Everything goes when the build, the form or the account is deleted.

CREATE TABLE feedback_forms (
	id TEXT PRIMARY KEY,
	-- Public address: /f/<slug>. Random, so forms can't be listed by guessing.
	slug TEXT NOT NULL UNIQUE,
	build_id TEXT NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
	owner_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	title TEXT NOT NULL,
	intro TEXT NOT NULL DEFAULT '',
	-- JSON array of questions (src/lib/shared/forms.ts); locked once a response exists.
	questions TEXT NOT NULL,
	status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
	response_count INTEGER NOT NULL DEFAULT 0,
	created_at INTEGER NOT NULL,
	updated_at INTEGER NOT NULL
) STRICT;
CREATE INDEX feedback_forms_owner ON feedback_forms (owner_id, created_at);
CREATE INDEX feedback_forms_build ON feedback_forms (build_id);

CREATE TABLE feedback_responses (
	id TEXT PRIMARY KEY,
	form_id TEXT NOT NULL REFERENCES feedback_forms (id) ON DELETE CASCADE,
	-- Set for signed-in members (one response each, deleted with their account); NULL for
	-- visitors. The author never sees who answered. No IP address or device is stored.
	user_id TEXT REFERENCES users (id) ON DELETE CASCADE,
	answers TEXT NOT NULL,
	created_at INTEGER NOT NULL
) STRICT;
CREATE INDEX feedback_responses_form ON feedback_responses (form_id, id);
CREATE UNIQUE INDEX feedback_responses_member ON feedback_responses (form_id, user_id)
	WHERE user_id IS NOT NULL;
-- A member's own answers, newest first (data export).
CREATE INDEX feedback_responses_user ON feedback_responses (user_id, created_at, id)
	WHERE user_id IS NOT NULL;

CREATE TABLE feedback_reports (
	form_id TEXT PRIMARY KEY REFERENCES feedback_forms (id) ON DELETE CASCADE,
	-- JSON: the AI's sections (ReportBody) plus the tallies at the time it was made.
	body TEXT NOT NULL,
	response_count INTEGER NOT NULL,
	model TEXT NOT NULL,
	-- View-only link /r/<share_token>; NULL when the author hasn't shared it (or turned it off).
	share_token TEXT UNIQUE,
	created_at INTEGER NOT NULL
) STRICT;
