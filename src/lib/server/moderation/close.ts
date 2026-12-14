// Closing the moderation trail of content that no longer exists (bug-hunt 6·M1). When a post or
// comment is deleted, or an account is wiped, its open reports are dismissed, its AI labels stop
// asking for a human, and any pending AI retry is dropped, so the item leaves the triage queue
// and the dashboard counts instead of sitting there with nothing left to decide on.

/**
 * Statements that close every open report, AI review flag and backlog row whose target is in
 * `targets`: a SQL query returning target keys ('post:<id>', 'comment:<id>', 'user:<id>').
 */
export function closeTrailStatements(
	db: D1Database,
	targets: string,
	...args: unknown[]
): D1PreparedStatement[] {
	return [
		db
			.prepare(
				`UPDATE reports SET status = 'dismissed' WHERE status = 'open' AND target IN (${targets})`
			)
			.bind(...args),
		db
			.prepare(
				`UPDATE ai_labels SET needs_human = 0 WHERE needs_human = 1 AND target IN (${targets})`
			)
			.bind(...args),
		db.prepare(`DELETE FROM moderation_backlog WHERE target IN (${targets})`).bind(...args)
	];
}

/** One target, for example 'post:<id>'. */
export function closeTargetStatements(db: D1Database, target: string) {
	return closeTrailStatements(db, 'SELECT ?', target);
}

/** Everything an account leaves behind: its profile, posts, comments and the comments on its posts. */
export function closeAccountStatements(db: D1Database, userId: string) {
	return closeTrailStatements(
		db,
		`SELECT 'user:' || ?1 UNION ALL SELECT 'post:' || id FROM posts WHERE author_id = ?1
		 UNION ALL SELECT 'comment:' || id FROM comments WHERE author_id = ?1
		 UNION ALL SELECT 'comment:' || k.id FROM comments k JOIN posts p ON p.id = k.post_id WHERE p.author_id = ?1`,
		userId
	);
}
