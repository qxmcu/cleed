// /api/search and /api/search/suggest (build-spec › API › Search), plus /api/rail for the feed
// pages' right rail.
import { Hono } from 'hono';
import type { ApiEnv } from './app.ts';
import { errors } from '../errors.ts';
import { enforceRateLimit } from '../ratelimit.ts';
import { search, SEARCH_TYPES, suggest, type SearchType } from '../content/search.ts';
import { railCards } from '../content/rail.ts';
import { normaliseTag, stackBuilds } from '../content/stack.ts';

export function searchRoutes() {
	const r = new Hono<ApiEnv>();
	// Builds using a tool (build-spec › API › Public).
	r.get('/stack/:tag', async (c) => {
		const tag = normaliseTag(c.req.param('tag'));
		if (!tag) throw errors.notFound();
		c.header('cache-control', 'private, no-store');
		return c.json(await stackBuilds(c.get('db'), c.get('me'), tag, c.req.query('cursor') ?? null));
	});
	r.get('/search', async (c) => {
		await enforceRateLimit(
			c.env.RL_READ_IP,
			'ip:' + (c.req.header('cf-connecting-ip') ?? 'unknown')
		);
		const q = (c.req.query('q') ?? '').slice(0, 100);
		const type = (c.req.query('type') ?? 'top') as SearchType;
		if (!SEARCH_TYPES.includes(type)) throw errors.badRequest();
		c.header('cache-control', 'private, no-store');
		return c.json(await search(c.get('db'), c.get('me'), q, type, c.req.query('cursor') ?? null));
	});
	r.get('/search/suggest', async (c) => {
		await enforceRateLimit(
			c.env.RL_READ_IP,
			'ip:' + (c.req.header('cf-connecting-ip') ?? 'unknown')
		);
		c.header('cache-control', 'private, no-store');
		return c.json(await suggest(c.get('db'), (c.req.query('q') ?? '').slice(0, 100), c.get('me')));
	});
	r.get('/rail', async (c) => {
		const me = c.get('me');
		if (!me) throw errors.unauthorized();
		c.header('cache-control', 'private, no-store');
		return c.json({
			cards: await railCards(c.env, c.get('db'), me, (p) => c.executionCtx.waitUntil(p))
		});
	});
	return r;
}
