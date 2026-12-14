// One way to change a member's prefs: a JSON merge patch (RFC 7396) applied inside the UPDATE.
// Quick toggles sent in separate requests each change only their own keys, so they never undo
// each other or overwrite settings other endpoints keep in prefs (dm, profile, career).
// A null value in the patch removes that key, so callers only pass real values.

export function prefsPatchStatement(
	db: D1Database,
	userId: string,
	patch: Record<string, unknown>,
	now = Date.now()
): D1PreparedStatement {
	return db
		.prepare(
			'UPDATE users SET prefs = json_patch(prefs, ?), updated_at = ? WHERE id = ? RETURNING prefs'
		)
		.bind(JSON.stringify(patch), now, userId);
}
