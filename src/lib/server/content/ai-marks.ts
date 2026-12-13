// "AI slop" marks on posts and builds (docs/last-minute-add-ons.md, item 11; rules in
// src/lib/shared/ai-marks.ts). One mark per member; members can take theirs back. Marks only
// add a label at the threshold: they never hide, rank down or remove content.
import { ApiError, errors } from '../errors.ts';
import type { SessionUser } from '../auth/session.ts';
import { AI_MARK_MIN_ACCOUNT_MS, aiMarkLabel } from '../../shared/ai-marks.ts';

export async function setAiMark(
	env: Env,
	me: SessionUser,
	postId: string,
	on: boolean,
	now = Date.now()
): Promise<{ marked: boolean; label: ReturnType<typeof aiMarkLabel> }> {
	const post = await env.DB.prepare(
		`SELECT p.author_id, p.status, u.age_band FROM posts p LEFT JOIN users u ON u.id = p.author_id
		  WHERE p.id = ?`
	)
		.bind(postId)
		.first<{ author_id: string; status: string; age_band: string | null }>();
	if (!post || post.status !== 'live') throw errors.notFound();
	if (post.author_id === me.id)
		throw new ApiError(400, 'ai_mark_own', 'You can’t mark your own post.');
	if (now - me.createdAt < AI_MARK_MIN_ACCOUNT_MS)
		throw new ApiError(
			403,
			'ai_mark_new',
			'Accounts can mark posts after their first week on Cleed.'
		);
	// The count moves only when a row is really added or removed, so repeats are no-ops.
	const results = on
		? await env.DB.batch([
				env.DB.prepare(
					'INSERT OR IGNORE INTO ai_marks (post_id, user_id, created_at) VALUES (?, ?, ?)'
				).bind(postId, me.id, now),
				env.DB.prepare(
					'UPDATE posts SET ai_marks = ai_marks + changes() WHERE id = ? RETURNING ai_marks'
				).bind(postId)
			])
		: await env.DB.batch([
				env.DB.prepare('DELETE FROM ai_marks WHERE post_id = ? AND user_id = ?').bind(
					postId,
					me.id
				),
				env.DB.prepare(
					'UPDATE posts SET ai_marks = max(0, ai_marks - changes()) WHERE id = ? RETURNING ai_marks'
				).bind(postId)
			]);
	const count = (results[1]?.results?.[0] as { ai_marks?: number } | undefined)?.ai_marks ?? 0;
	return { marked: on, label: aiMarkLabel(count, post.age_band !== '18+') };
}
