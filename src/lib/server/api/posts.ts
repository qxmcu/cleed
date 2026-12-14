// /api/feed and /api/posts (build-spec › API › Posts).
import { Hono } from 'hono';
import { uploadsEnabled } from './media.ts';
import type { ApiEnv } from './app.ts';
import { jsonBody } from './app.ts';
import { ApiError, errors } from '../errors.ts';
import { enforceRateLimit, enforceWriteLimit } from '../ratelimit.ts';
import { asActor, masksSwears, requireWriter } from '../permissions.ts';
import { renderMarkdown } from '../content/markdown.ts';
import { BODY_MAX } from '../../shared/post-rules.ts';
import { createPost, deletePost, editPost, parsePostInput } from '../content/posts.ts';
import { castVote } from '../content/votes.ts';
import { countNewer, loadFeed, parseFeedQuery } from '../content/feed.ts';
import { moderationWordLists } from '../moderation/review.ts';
import { loadPostPage } from '../content/post-page.ts';
import { reviewAiMark, setAiMark } from '../content/ai-marks.ts';
import { setRepost } from '../content/reposts.ts';
import { BOOKMARK_TABS, loadBookmarks, type BookmarkTab } from '../content/bookmarks.ts';
import { patchBuild } from '../content/builds.ts';

export function postRoutes() {
	const r = new Hono<ApiEnv>();

	r.get('/feed', async (c) => {
		const me = c.get('me');
		const url = new URL(c.req.url);
		const q = parseFeedQuery(url, me);
		const since = Number(url.searchParams.get('since'));
		if (Number.isFinite(since) && since > 0) {
			return c.json({ newCount: await countNewer(c.get('db'), me, q, since) });
		}
		const page = await loadFeed(c.env, c.get('db'), me, q, (p) => c.executionCtx.waitUntil(p));
		return c.json({ items: page.items, nextCursor: page.nextCursor });
	});

	r.post('/posts', async (c) => {
		const me = requireWriter(c.get('me'));
		await enforceWriteLimit(c.env, me);
		const input = parsePostInput(await jsonBody(c.req.raw), uploadsEnabled(c.env));
		const actor = await asActor(c.env, me);
		const res = await createPost(c.env, c.req.raw, actor, input, (p) =>
			c.executionCtx.waitUntil(p)
		);
		return c.json(res, 201);
	});

	// Editor preview: the same sanitising renderer posts use when saved, so the preview matches.
	r.post('/markdown/preview', async (c) => {
		const me = requireWriter(c.get('me'));
		await enforceRateLimit(c.env.RL_READ_IP, `user:${me.id}`);
		const body = await jsonBody<{ body?: unknown }>(c.req.raw);
		const src = typeof body.body === 'string' ? body.body : '';
		if ([...src].length > BODY_MAX)
			throw new ApiError(
				400,
				'body_too_long',
				`That's over ${BODY_MAX.toLocaleString('en-GB')} characters.`
			);
		const words = await moderationWordLists(c.env);
		const mask = masksSwears(me);
		return c.json({
			html: renderMarkdown(src, { mask, extraWords: mask ? words.masked : words.always })
		});
	});

	r.get('/posts/:id', async (c) => {
		const page = await loadPostPage(c.env, c.get('db'), c.get('me'), c.req.param('id'));
		if (!page) throw errors.notFound();
		return c.json(page);
	});

	r.patch('/posts/:id', async (c) => {
		const me = requireWriter(c.get('me'));
		const body = await jsonBody(c.req.raw);
		const actor = await asActor(c.env, me);
		// Discussion controls: lock/close and the pinned "Top answer".
		if ('locked' in body || 'topAnswer' in body) {
			return c.json(await discussionControls(c.env, actor.id, c.req.param('id'), body));
		}
		const input = parsePostInput(body, uploadsEnabled(c.env));
		return c.json(
			await editPost(c.env, actor, c.req.param('id'), input, (p) => c.executionCtx.waitUntil(p))
		);
	});

	r.delete('/posts/:id', async (c) => {
		const me = requireWriter(c.get('me'));
		return c.json(await deletePost(c.env, await asActor(c.env, me), c.req.param('id')));
	});

	r.post('/posts/:id/vote', async (c) => {
		const me = requireWriter(c.get('me'));
		await enforceRateLimit(c.env.RL_WRITE, `user:${me.id}`);
		const body = await jsonBody<{ value?: unknown; reason?: unknown }>(c.req.raw);
		if (body.value !== 1 && body.value !== -1 && body.value !== 0) throw errors.badRequest();
		const reason = typeof body.reason === 'string' ? body.reason : null;
		return c.json(
			await castVote(
				c.env,
				await asActor(c.env, me),
				{ type: 'post', id: c.req.param('id') },
				body.value,
				reason
			)
		);
	});

	// Pin to profile (own posts). A build pins into Featured builds; any other post becomes the
	// one pinned post at the top of the profile's Posts tab.
	r.put('/posts/:id/pin', async (c) => {
		const me = requireWriter(c.get('me'));
		await enforceWriteLimit(c.env, me);
		const body = await jsonBody<{ on?: unknown }>(c.req.raw);
		if (typeof body.on !== 'boolean') throw errors.badRequest();
		const id = c.req.param('id');
		const p = await c
			.get('db')
			.first<{ type: string; author_id: string; status: string; repost: number }>(
				'SELECT type, author_id, status, repost FROM posts WHERE id = ?',
				id
			);
		if (!p || p.author_id !== me.id || p.status !== 'live' || p.repost) throw errors.notFound();
		if (p.type === 'build') {
			const res = await patchBuild(c.env, await asActor(c.env, me), id, { featured: body.on });
			return c.json({ pinned: res.featured });
		}
		await c
			.get('db')
			.run(
				body.on
					? 'UPDATE users SET pinned_post_id = ? WHERE id = ?'
					: 'UPDATE users SET pinned_post_id = NULL WHERE id = ? AND pinned_post_id = ?',
				...(body.on ? [id, me.id] : [me.id, id])
			);
		return c.json({ pinned: body.on });
	});

	// Saved items for /bookmarks (posts or news), 25 a page.
	r.get('/bookmarks', async (c) => {
		const me = c.get('me');
		if (!me) throw errors.unauthorized();
		const t = c.req.query('tab');
		const tab: BookmarkTab = (BOOKMARK_TABS as readonly string[]).includes(t ?? '')
			? (t as BookmarkTab)
			: 'posts';
		return c.json(await loadBookmarks(c.env, c.get('db'), me, tab, c.req.query('cursor') ?? null));
	});

	// Plain repost of a post, build or news item: { kind: 'post' | 'news', id, on }.
	r.put('/reposts', async (c) => {
		const me = requireWriter(c.get('me'));
		await enforceWriteLimit(c.env, me);
		const body = await jsonBody<{ kind?: unknown; id?: unknown; on?: unknown }>(c.req.raw);
		if (
			(body.kind !== 'post' && body.kind !== 'news') ||
			typeof body.id !== 'string' ||
			!/^[0-9A-Z]{26}$/.test(body.id) ||
			typeof body.on !== 'boolean'
		)
			throw errors.badRequest();
		return c.json(
			await setRepost(c.env, await asActor(c.env, me), { kind: body.kind, id: body.id }, body.on)
		);
	});

	r.put('/posts/:id/ai-mark', async (c) => {
		const me = requireWriter(c.get('me'));
		await enforceWriteLimit(c.env, me);
		const body = await jsonBody<{ on?: unknown }>(c.req.raw);
		if (typeof body.on !== 'boolean') throw errors.badRequest();
		const id = c.req.param('id');
		if (!/^[0-9A-Z]{26}$/.test(id)) throw errors.notFound();
		return c.json(await setAiMark(c.env, me, id, body.on));
	});

	// Moderators (admins, or mods of the post's community) confirm or dismiss the AI label.
	r.post('/posts/:id/ai-mark/review', async (c) => {
		const me = requireWriter(c.get('me'));
		await enforceWriteLimit(c.env, me);
		const body = await jsonBody<{ decision?: unknown }>(c.req.raw);
		if (body.decision !== 'confirm' && body.decision !== 'dismiss') throw errors.badRequest();
		const id = c.req.param('id');
		if (!/^[0-9A-Z]{26}$/.test(id)) throw errors.notFound();
		return c.json(await reviewAiMark(c.env, me, id, body.decision));
	});

	r.post('/posts/:id/bookmark', async (c) => {
		const me = requireWriter(c.get('me'));
		const body = await jsonBody<{ on?: unknown }>(c.req.raw);
		if (typeof body.on !== 'boolean') throw errors.badRequest();
		const id = c.req.param('id');
		const exists = await c
			.get('db')
			.first("SELECT 1 FROM posts WHERE id = ? AND status = 'live'", id);
		if (!exists) throw errors.notFound();
		if (body.on)
			await c
				.get('db')
				.run(
					'INSERT OR IGNORE INTO bookmarks (user_id, target, created_at) VALUES (?, ?, ?)',
					me.id,
					`post:${id}`,
					Date.now()
				);
		else
			await c
				.get('db')
				.run('DELETE FROM bookmarks WHERE user_id = ? AND target = ?', me.id, `post:${id}`);
		return c.json({ bookmarked: body.on });
	});

	r.post('/posts/:id/hide', async (c) => {
		const me = requireWriter(c.get('me'));
		const id = c.req.param('id');
		const exists = await c.get('db').first('SELECT 1 FROM posts WHERE id = ?', id);
		if (!exists) throw errors.notFound();
		await c
			.get('db')
			.run('INSERT OR IGNORE INTO hidden_posts (user_id, post_id) VALUES (?, ?)', me.id, id);
		return c.json({ hidden: true });
	});

	return r;
}

async function discussionControls(
	env: Env,
	userId: string,
	id: string,
	body: Record<string, unknown>
) {
	const p = await env.DB.prepare(
		"SELECT author_id, type FROM posts WHERE id = ? AND status = 'live'"
	)
		.bind(id)
		.first<{ author_id: string; type: string }>();
	if (!p) throw errors.notFound();
	if (p.author_id !== userId) throw errors.forbidden('Only the author can do that.');
	if (p.type !== 'discussion')
		throw new ApiError(
			400,
			'not_discussion',
			'Only discussions can be locked or have a top answer.'
		);
	const sets: string[] = [];
	const args: unknown[] = [];
	if ('locked' in body) {
		if (typeof body.locked !== 'boolean') throw errors.badRequest();
		sets.push('is_locked = ?');
		args.push(body.locked ? 1 : 0);
	}
	if ('topAnswer' in body) {
		const cid = body.topAnswer;
		if (cid !== null && typeof cid !== 'string') throw errors.badRequest();
		if (cid) {
			const cm = await env.DB.prepare(
				"SELECT 1 FROM comments WHERE id = ? AND post_id = ? AND status = 'live' AND parent_id IS NULL"
			)
				.bind(cid, id)
				.first();
			if (!cm) throw errors.notFound();
		}
		sets.push('pinned_comment_id = ?');
		args.push(cid);
	}
	await env.DB.prepare(`UPDATE posts SET ${sets.join(', ')} WHERE id = ?`)
		.bind(...args, id)
		.run();
	return { ok: true };
}
