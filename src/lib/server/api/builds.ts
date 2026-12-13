// /api builds, feedback, hubs, link previews and Ship Friday (build-spec › API › Builds and
// hubs, Feedback, Public).
import { Hono } from 'hono';
import type { ApiEnv } from './app.ts';
import { jsonBody } from './app.ts';
import { ApiError, errors } from '../errors.ts';
import { enforceRateLimit, enforceWriteLimit } from '../ratelimit.ts';
import { asActor, canSeeMature, requireWriter } from '../permissions.ts';
import { uploadsEnabled } from './media.ts';
import {
	addCollaborator,
	confirmCollaborator,
	parseBuildPatch,
	patchBuild,
	removeCollaborator,
	requestFeedback,
	setFeaturedOrder
} from '../content/builds.ts';
import {
	createFeedback,
	editFeedback,
	FEEDBACK_SORTS,
	feedbackSummary,
	listFeedback,
	markHelpful,
	parseFeedback,
	replyToFeedback,
	type FeedbackSort
} from '../content/feedback.ts';
import { createHub, patchHub, setPostHub } from '../content/hubs.ts';
import { unfurl, urlAllowed } from '../content/unfurl.ts';
import { loadWeek, weekBounds } from '../content/ship-friday.ts';

const ID = /^[0-9A-Z]{26}$/;
const id = (v: string | undefined) => {
	if (!v || !ID.test(v)) throw errors.notFound();
	return v;
};

export function buildRoutes() {
	const r = new Hono<ApiEnv>();

	// ── Owner controls ──
	r.patch('/builds/:id', async (c) => {
		const me = requireWriter(c.get('me'));
		const patch = parseBuildPatch(await jsonBody(c.req.raw));
		return c.json(await patchBuild(c.env, await asActor(c.env, me), id(c.req.param('id')), patch));
	});

	r.post('/builds/:id/request-feedback', async (c) => {
		const me = requireWriter(c.get('me'));
		return c.json(await requestFeedback(c.env, await asActor(c.env, me), id(c.req.param('id'))));
	});

	r.put('/me/featured', async (c) => {
		const me = requireWriter(c.get('me'));
		const body = await jsonBody<{ ids?: unknown }>(c.req.raw);
		return c.json(await setFeaturedOrder(c.env, await asActor(c.env, me), body.ids));
	});

	// ── Collaborators ──
	r.post('/builds/:id/collaborators', async (c) => {
		const me = requireWriter(c.get('me'));
		await enforceWriteLimit(c.env, me);
		const body = await jsonBody<{ handle?: unknown }>(c.req.raw);
		return c.json(
			await addCollaborator(c.env, await asActor(c.env, me), id(c.req.param('id')), body.handle),
			201
		);
	});

	r.post('/builds/:id/collaborators/confirm', async (c) => {
		const me = requireWriter(c.get('me'));
		const body = await jsonBody<{ accept?: unknown }>(c.req.raw);
		return c.json(
			await confirmCollaborator(c.env, await asActor(c.env, me), id(c.req.param('id')), body.accept)
		);
	});

	r.delete('/builds/:id/collaborators/:userId', async (c) => {
		const me = requireWriter(c.get('me'));
		return c.json(
			await removeCollaborator(
				c.env,
				await asActor(c.env, me),
				id(c.req.param('id')),
				id(c.req.param('userId'))
			)
		);
	});

	// ── Feedback ──
	r.get('/builds/:id/feedback', async (c) => {
		const url = new URL(c.req.url);
		const sort = (FEEDBACK_SORTS as readonly string[]).includes(url.searchParams.get('sort') ?? '')
			? (url.searchParams.get('sort') as FeedbackSort)
			: 'helpful';
		const ratingRaw = Number(url.searchParams.get('rating'));
		const rating =
			Number.isInteger(ratingRaw) && ratingRaw >= 1 && ratingRaw <= 5 ? ratingRaw : null;
		const buildId = id(c.req.param('id'));
		const db = c.get('db');
		const list = await listFeedback(db, c.get('me'), buildId, {
			sort,
			rating,
			cursor: url.searchParams.get('cursor')
		});
		return c.json(list);
	});

	r.get('/builds/:id/feedback/summary', async (c) => {
		const buildId = id(c.req.param('id'));
		const db = c.get('db');
		const author = await db.first<{ author_id: string; is_mature: number }>(
			"SELECT author_id, is_mature FROM posts WHERE id = ? AND type = 'build' AND status = 'live'",
			buildId
		);
		const me = c.get('me');
		if (
			!author ||
			(author.is_mature &&
				(me?.ageBand !== '18+' || (!canSeeMature(me) && me.id !== author.author_id)))
		)
			throw errors.notFound();
		return c.json(await feedbackSummary(db, c.get('me'), buildId, author.author_id));
	});

	r.post('/builds/:id/feedback', async (c) => {
		const me = requireWriter(c.get('me'));
		await enforceWriteLimit(c.env, me);
		const input = parseFeedback(await jsonBody(c.req.raw), uploadsEnabled(c.env));
		return c.json(
			await createFeedback(c.env, await asActor(c.env, me), id(c.req.param('id')), input),
			201
		);
	});

	r.patch('/feedback/:id', async (c) => {
		const me = requireWriter(c.get('me'));
		const input = parseFeedback(await jsonBody(c.req.raw), uploadsEnabled(c.env));
		return c.json(
			await editFeedback(c.env, await asActor(c.env, me), id(c.req.param('id')), input)
		);
	});

	r.post('/feedback/:id/helpful', async (c) => {
		const me = requireWriter(c.get('me'));
		const body = await jsonBody<{ on?: unknown }>(c.req.raw);
		return c.json(
			await markHelpful(c.env, await asActor(c.env, me), id(c.req.param('id')), body.on)
		);
	});

	r.post('/feedback/:id/reply', async (c) => {
		const me = requireWriter(c.get('me'));
		await enforceWriteLimit(c.env, me);
		const body = await jsonBody<{ body?: unknown }>(c.req.raw);
		return c.json(
			await replyToFeedback(c.env, await asActor(c.env, me), id(c.req.param('id')), body.body)
		);
	});

	// ── Hubs ──
	r.post('/hubs', async (c) => {
		const me = requireWriter(c.get('me'));
		await enforceWriteLimit(c.env, me);
		return c.json(await createHub(c.env, await asActor(c.env, me), await jsonBody(c.req.raw)), 201);
	});

	r.patch('/hubs/:id', async (c) => {
		const me = requireWriter(c.get('me'));
		return c.json(
			await patchHub(
				c.env,
				await asActor(c.env, me),
				id(c.req.param('id')),
				await jsonBody(c.req.raw)
			)
		);
	});

	r.post('/hubs/:id/posts', async (c) => {
		const me = requireWriter(c.get('me'));
		const body = await jsonBody<{ postId?: unknown }>(c.req.raw);
		return c.json(
			await setPostHub(c.env, await asActor(c.env, me), id(c.req.param('id')), body.postId, true)
		);
	});

	r.delete('/hubs/:id/posts/:postId', async (c) => {
		const me = requireWriter(c.get('me'));
		return c.json(
			await setPostHub(
				c.env,
				await asActor(c.env, me),
				id(c.req.param('id')),
				c.req.param('postId'),
				false
			)
		);
	});

	// ── Link preview in the editor (the same safe unfurler posts use) ──
	r.post('/unfurl', async (c) => {
		const me = requireWriter(c.get('me'));
		await enforceRateLimit(c.env.RL_WRITE, `user:${me.id}`);
		const body = await jsonBody<{ url?: unknown }>(c.req.raw);
		if (typeof body.url !== 'string' || body.url.length > 2048 || !urlAllowed(body.url))
			throw new ApiError(400, 'url', 'Links must start with https://');
		const meta = await unfurl(c.env, body.url);
		return c.json({ preview: meta });
	});

	// ── Ship Friday ──
	r.get('/ship-friday/:week', async (c) => {
		const week = c.req.param('week');
		if (!weekBounds(week)) throw errors.notFound();
		return c.json({ week, entries: await loadWeek(c.get('db'), c.get('me'), week) });
	});

	return r;
}
