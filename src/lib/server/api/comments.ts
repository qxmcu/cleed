// /api/posts/:id/comments and /api/comments/:id (build-spec › API › Comments).
import { Hono } from 'hono';
import type { ApiEnv } from './app.ts';
import { jsonBody } from './app.ts';
import { errors } from '../errors.ts';
import { enforceRateLimit } from '../ratelimit.ts';
import { asActor, requireWriter } from '../permissions.ts';
import {
	COMMENT_SORTS,
	createComment,
	deleteComment,
	editComment,
	loadComments,
	type CommentSort
} from '../content/comments.ts';
import { castVote } from '../content/votes.ts';

export function commentRoutes() {
	const r = new Hono<ApiEnv>();

	r.get('/posts/:id/comments', async (c) => {
		const me = c.get('me');
		const post = await c
			.get('db')
			.first<{ id: string; author_id: string; status: string }>(
				'SELECT id, author_id, status FROM posts WHERE id = ?',
				c.req.param('id')
			);
		if (!post || (post.status === 'held' && post.author_id !== me?.id)) throw errors.notFound();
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
		await enforceRateLimit(c.env.RL_WRITE, `user:${me.id}`);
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
		return c.json(await editComment(c.env, me, c.req.param('id'), await jsonBody(c.req.raw)));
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
