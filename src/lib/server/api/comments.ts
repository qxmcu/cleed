// /api/posts/:id/comments and /api/comments/:id (build-spec › API › Comments).
import { Hono } from 'hono';
import type { ApiEnv } from './app.ts';
import { jsonBody } from './app.ts';
import { errors } from '../errors.ts';
import { enforceRateLimit, enforceWriteLimit } from '../ratelimit.ts';
import { asActor, canSeeMature, requireWriter } from '../permissions.ts';
import {
	COMMENT_SORTS,
	createComment,
	deleteComment,
	editComment,
	loadComments,
	type CommentSort
} from '../content/comments.ts';
import { castVote } from '../content/votes.ts';
import { canSeePostCommunity } from '../content/private-communities.ts';

export function commentRoutes() {
	const r = new Hono<ApiEnv>();

	r.get('/posts/:id/comments', async (c) => {
		const me = c.get('me');
		const post = await c.get('db').first<{
			id: string;
			author_id: string;
			status: string;
			is_mature: number;
			community_hidden: number;
			also_main: number;
			community_id: string | null;
		}>('SELECT id, author_id, status, is_mature, community_hidden, also_main, community_id FROM posts WHERE id = ?', c.req.param('id'));
		if (
			!post ||
			(post.community_hidden &&
				!post.also_main &&
				me?.id !== post.author_id &&
				me?.role !== 'admin') ||
			(post.is_mature && !canSeeMature(me) && me?.id !== post.author_id) ||
			(post.status === 'held' && post.author_id !== me?.id && me?.role !== 'admin') ||
			// Private-community threads are for members only, as on the post page.
			!(await canSeePostCommunity(c.get('db'), me, post.community_id))
		)
			throw errors.notFound();
		if (
			me &&
			me.id !== post.author_id &&
			(await c
				.get('db')
				.first(
					`SELECT 1 FROM blocks WHERE (user_id = ? AND blocked_id = ?) OR (user_id = ? AND blocked_id = ?) LIMIT 1`,
					me.id,
					post.author_id,
					post.author_id,
					me.id
				))
		)
			throw errors.notFound();
		const s = c.req.query('sort');
		const sort: CommentSort = (COMMENT_SORTS as readonly string[]).includes(s ?? '')
			? (s as CommentSort)
			: 'best';
		return c.json(
			await loadComments(c.env, c.get('db'), me, post, {
				sort,
				cursor: c.req.query('cursor') ?? null,
				root: c.req.query('thread') ?? null
			})
		);
	});

	r.post('/posts/:id/comments', async (c) => {
		const me = requireWriter(c.get('me'));
		await enforceWriteLimit(c.env, me);
		const body = await jsonBody(c.req.raw);
		const res = await createComment(
			c.env,
			c.req.raw,
			await asActor(c.env, me),
			c.req.param('id'),
			body,
			(p) => c.executionCtx.waitUntil(p)
		);
		return c.json(res, 201);
	});

	r.patch('/comments/:id', async (c) => {
		const me = requireWriter(c.get('me'));
		return c.json(
			await editComment(c.env, me, c.req.param('id'), await jsonBody(c.req.raw), (p) =>
				c.executionCtx.waitUntil(p)
			)
		);
	});

	r.delete('/comments/:id', async (c) => {
		const me = requireWriter(c.get('me'));
		return c.json(await deleteComment(c.env, me, c.req.param('id')));
	});

	r.post('/comments/:id/vote', async (c) => {
		const me = requireWriter(c.get('me'));
		await enforceRateLimit(c.env.RL_WRITE, `user:${me.id}`);
		const body = await jsonBody<{ value?: unknown }>(c.req.raw);
		if (body.value !== 1 && body.value !== -1 && body.value !== 0) throw errors.badRequest();
		return c.json(
			await castVote(
				c.env,
				await asActor(c.env, me),
				{ type: 'comment', id: c.req.param('id') },
				body.value,
				null
			)
		);
	});

	return r;
}
