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
	blockCommunity,
	unblockCommunity,
	leaveCommunity,
	listCommunities,
	updateMembership
} from '../content/communities.ts';
import { loadCommunityFeed } from '../content/feed.ts';
import {
	acceptInvite,
	canSeeCommunity,
	createInvite,
	invitePreview,
	revokeInvites,
	setVisibility
} from '../content/private-communities.ts';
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
		const row = await db.first<{ id: string; visibility: string }>(
			'SELECT id, visibility FROM communities WHERE slug = ?',
			c.req.param('slug')
		);
		if (!row || !(await canSeeCommunity(db, c.get('me'), row.id, row.visibility)))
			throw errors.notFound();
		return c.json(
			await loadCommunityFeed(c.env, db, c.get('me'), row.id, sort, c.req.query('cursor') ?? null)
		);
	});
	r.put('/communities/:slug/block', async (c) =>
		c.json(await blockCommunity(c.env, c.get('me'), c.req.param('slug')))
	);
	r.delete('/communities/:slug/block', async (c) =>
		c.json(await unblockCommunity(c.env, c.get('me'), c.req.param('slug')))
	);
	r.post('/communities/:slug/join', async (c) => {
		const body = c.req.header('content-type')?.includes('json') ? await jsonBody(c.req.raw) : {};
		return c.json(await joinCommunity(c.env, c.get('me'), c.req.param('slug'), body));
	});
	r.post('/communities/:slug/leave', async (c) =>
		c.json(await leaveCommunity(c.env, c.get('me'), c.req.param('slug')))
	);
	r.patch('/communities/:slug/membership', async (c) =>
		c.json(
			await updateMembership(c.env, c.get('me'), c.req.param('slug'), await jsonBody(c.req.raw))
		)
	);
	// Private communities: invite links (mods), visibility (owner), and joining by invite.
	r.post('/communities/:slug/invites', async (c) =>
		c.json(await createInvite(c.env, c.get('db'), c.get('me'), c.req.param('slug')), 201)
	);
	r.delete('/communities/:slug/invites', async (c) =>
		c.json(await revokeInvites(c.env, c.get('db'), c.get('me'), c.req.param('slug')))
	);
	r.put('/communities/:slug/visibility', async (c) => {
		const body = await jsonBody<{ visibility?: unknown }>(c.req.raw);
		return c.json(
			await setVisibility(c.env, c.get('db'), c.get('me'), c.req.param('slug'), body.visibility)
		);
	});
	r.get('/community-invites/:token', async (c) => {
		c.header('cache-control', 'private, no-store');
		const preview = await invitePreview(c.env, c.req.param('token'));
		if (!preview) throw errors.notFound();
		return c.json(preview);
	});
	r.post('/community-invites/:token/accept', async (c) => {
		const body = c.req.header('content-type')?.includes('json') ? await jsonBody(c.req.raw) : {};
		return c.json(await acceptInvite(c.env, c.get('me'), c.req.param('token'), body));
	});
	return r;
}
