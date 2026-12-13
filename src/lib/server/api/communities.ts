// /api/communities (build-spec › API › Communities): directory, page, posts, join/leave,
// membership settings and create. Mod actions are in moderation.ts (/communities/:slug/mod/*).
import { Hono } from 'hono';
import type { ApiEnv } from './app.ts';
import { jsonBody } from './app.ts';
import { errors } from '../errors.ts';
import { enforceRateLimit } from '../ratelimit.ts';
import {
	communityPage,
	createCommunity,
	joinCommunity,
	leaveCommunity,
	listCommunities,
	updateMembership
} from '../content/communities.ts';
import { loadCommunityFeed } from '../content/feed.ts';
import {
	COMMUNITY_POST_SORTS,
	COMMUNITY_SORTS,
	type CommunityPostSort,
	type CommunitySort
} from '../../shared/communities.ts';

export function communityRoutes() {
	const r = new Hono<ApiEnv>();
	r.get('/communities', async (c) => {
		await enforceRateLimit(
			c.env.RL_READ_IP,
			'ip:' + (c.req.header('cf-connecting-ip') ?? 'unknown')
		);
		const sort = (c.req.query('sort') ?? 'active') as CommunitySort;
		if (!COMMUNITY_SORTS.includes(sort)) throw errors.badRequest();
		c.header('cache-control', 'private, no-store');
		return c.json(
			await listCommunities(c.env, c.get('db'), c.get('me'), {
				q: c.req.query('q') ?? '',
				sort,
				category: c.req.query('category') ?? '',
				cursor: c.req.query('cursor') ?? null
			})
		);
	});
	r.post('/communities', async (c) =>
		c.json(await createCommunity(c.env, c.req.raw, c.get('me'), await jsonBody(c.req.raw)), 201)
	);
	r.get('/communities/:slug', async (c) => {
		const page = await communityPage(c.get('db'), c.get('me'), c.req.param('slug'));
		if (!page) throw errors.notFound();
		return c.json(page);
	});
	r.get('/communities/:slug/posts', async (c) => {
		const sort = (c.req.query('sort') ?? 'hot') as CommunityPostSort;
		if (!COMMUNITY_POST_SORTS.includes(sort)) throw errors.badRequest();
		const db = c.get('db');
		const row = await db.first<{ id: string }>(
			'SELECT id FROM communities WHERE slug = ?',
			c.req.param('slug')
		);
		if (!row) throw errors.notFound();
		return c.json(
			await loadCommunityFeed(c.env, db, c.get('me'), row.id, sort, c.req.query('cursor') ?? null)
		);
	});
	r.post('/communities/:slug/join', async (c) =>
		c.json(await joinCommunity(c.env, c.get('me'), c.req.param('slug')))
	);
	r.post('/communities/:slug/leave', async (c) =>
		c.json(await leaveCommunity(c.env, c.get('me'), c.req.param('slug')))
	);
	r.patch('/communities/:slug/membership', async (c) =>
		c.json(
			await updateMembership(c.env, c.get('me'), c.req.param('slug'), await jsonBody(c.req.raw))
		)
	);
	return r;
}
