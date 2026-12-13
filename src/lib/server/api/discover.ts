// Build discovery routes (docs/last-minute-add-ons.md, item 10).
import { Hono } from 'hono';
import type { ApiEnv } from './app.ts';
import { jsonBody } from './app.ts';
import { errors } from '../errors.ts';
import { enforceWriteLimit } from '../ratelimit.ts';
import { requireWriter } from '../permissions.ts';
import { listDiscover, removeListing, saveListing, setUpvote } from '../content/discover.ts';
import { DISCOVER_PERIODS, type DiscoverPeriod } from '../../shared/discover.ts';

const ID = /^[0-9A-Z]{26}$/;

export function discoverRoutes() {
	const r = new Hono<ApiEnv>();

	r.get('/discover', async (c) => {
		const raw = c.req.query('period') ?? 'today';
		const period = (DISCOVER_PERIODS.map(([p]) => p) as string[]).includes(raw)
			? (raw as DiscoverPeriod)
			: 'today';
		return c.json(
			await listDiscover(c.env, c.get('db'), c.get('me'), {
				period,
				cursor: c.req.query('cursor') ?? null
			})
		);
	});

	r.post('/discover', async (c) => {
		const me = requireWriter(c.get('me'));
		await enforceWriteLimit(c.env, me);
		const body = await jsonBody<Record<string, unknown>>(c.req.raw);
		return c.json(await saveListing(c.env, c.get('db'), me, body), 201);
	});

	r.delete('/discover/:id', async (c) => {
		const me = requireWriter(c.get('me'));
		const id = c.req.param('id');
		if (!ID.test(id)) throw errors.notFound();
		return c.json(await removeListing(c.env, c.get('db'), me, id));
	});

	r.put('/discover/:id/upvote', async (c) => {
		const me = requireWriter(c.get('me'));
		await enforceWriteLimit(c.env, me);
		const body = await jsonBody<{ on?: unknown }>(c.req.raw);
		if (typeof body.on !== 'boolean') throw errors.badRequest();
		const id = c.req.param('id');
		if (!ID.test(id)) throw errors.notFound();
		return c.json(await setUpvote(c.env, c.get('db'), me, id, body.on));
	});

	return r;
}
