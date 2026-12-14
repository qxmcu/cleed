// "AI slop" marks on posts and builds (docs/last-minute-add-ons.md, item 11; rules in
// src/lib/shared/ai-marks.ts). One mark per member; members can take theirs back. Marks only
// add a label at the threshold: they never hide, rank down or remove content.
import { ApiError, errors } from '../errors.ts';
import { ulid } from '../../shared/ulid.ts';
import type { SessionUser } from '../auth/session.ts';
import {
	AI_MARK_MIN_ACCOUNT_MS,
	AI_MARK_THRESHOLD,
	aiMarkView,
	type AiMarkLabel,
	type AiMarkState
} from '../../shared/ai-marks.ts';

export async function setAiMark(
	env: Env,
	me: SessionUser,
	postId: string,
	on: boolean,
	now = Date.now()
): Promise<{ marked: boolean; label: AiMarkLabel | null }> {
	const post = await env.DB.prepare(
		`SELECT p.author_id, p.status, p.ai_mark_state, u.age_band FROM posts p
		   LEFT JOIN users u ON u.id = p.author_id WHERE p.id = ?`
	)
		.bind(postId)
		.first<{
			author_id: string;
			status: string;
			ai_mark_state: AiMarkState;
			age_band: string | null;
		}>();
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
	// The marker sees what the public sees: the label only once a moderator confirmed it.
	return {
		marked: on,
		label: aiMarkView(count, post.ai_mark_state, post.age_band !== '18+', 'public').label
	};
}

/** Whether `me` moderates this post: a Cleed admin, or a moderator of the post's community. */
export async function moderatesPost(
	env: Env,
	me: SessionUser,
	communityId: string | null
): Promise<boolean> {
	if (me.role === 'admin') return true;
	if (!communityId) return false;
	return !!(await env.DB.prepare(
		'SELECT 1 FROM community_mods WHERE community_id = ? AND user_id = ?'
	)
		.bind(communityId, me.id)
		.first());
}

/** A moderator confirms the label (everyone sees it) or dismisses it (nobody does). */
export async function reviewAiMark(
	env: Env,
	me: SessionUser,
	postId: string,
	decision: 'confirm' | 'dismiss',
	now = Date.now()
): Promise<{ state: AiMarkState }> {
	const post = await env.DB.prepare(
		'SELECT community_id, author_id, ai_marks, status FROM posts WHERE id = ?'
	)
		.bind(postId)
		.first<{ community_id: string | null; author_id: string; ai_marks: number; status: string }>();
	if (!post || post.status !== 'live') throw errors.notFound();
	if (!(await moderatesPost(env, me, post.community_id))) throw errors.forbidden();
	// Nobody reviews the label on their own post, a mod or admin included (6·M14).
	if (post.author_id === me.id)
		throw errors.forbidden('Another moderator has to review the label on your own post.');
	if (post.ai_marks < AI_MARK_THRESHOLD)
		throw new ApiError(400, 'ai_mark_below_threshold', 'This post has no AI label to review.');
	const state: AiMarkState = decision === 'confirm' ? 'confirmed' : 'dismissed';
	// The review is logged like every other moderation decision.
	await env.DB.batch([
		env.DB.prepare('UPDATE posts SET ai_mark_state = ? WHERE id = ?').bind(state, postId),
		env.DB.prepare(
			`INSERT INTO moderation_actions (id, actor_id, community_id, target, action, reason, created_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?)`
		).bind(
			ulid(now),
			me.id,
			post.community_id,
			'post:' + postId,
			'ai_mark_' + state,
			decision === 'confirm' ? 'AI-use label confirmed.' : 'AI-use label dismissed.',
			now
		)
	]);
	return { state };
}
