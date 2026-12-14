// Profile and career endpoints (build-spec › Career profile › Data and API; Portfolio profile).
import { Hono } from 'hono';
import type { ApiEnv } from './app.ts';
import { jsonBody } from './app.ts';
import { errors } from '../errors.ts';
import { enforceRateLimit, enforceWriteLimit } from '../ratelimit.ts';
import { requireWriter } from '../permissions.ts';
import { recordConsent } from '../consent.ts';
import {
	confirmVerification,
	createEntry,
	deleteEntry,
	importEntries,
	loadCareer,
	reorder,
	saveSettings,
	startVerification,
	suggestOrganisations,
	updateEntry
} from '../content/career.ts';
import {
	findProfile,
	profileBuilds,
	profileFeedback,
	profilePosts,
	saveProfile
} from '../content/profile.ts';

const ID = /^[0-9A-Z]{26}$/;
const id = (v: string | undefined) => {
	if (!v || !ID.test(v)) throw errors.notFound();
	return v;
};

export function profileRoutes() {
	const r = new Hono<ApiEnv>();

	r.patch('/me/profile', async (c) => {
		const me = requireWriter(c.get('me'));
		await enforceRateLimit(c.env.RL_WRITE, `user:${me.id}`);
		return c.json(await saveProfile(c.env, me, await jsonBody(c.req.raw)));
	});

	// Same rule as the profile page: content shows for active members only (a suspended,
	// banned, deleting or unfinished account shows none), except to the member themself.
	const user = async (
		db: ApiEnv['Variables']['db'],
		handle: string,
		me?: { id: string } | null
	) => {
		const found = await findProfile(db, handle);
		const u = found?.user;
		if (!u || (u.status !== 'active' && me?.id !== u.id) || u.status === 'banned')
			throw errors.notFound();
		return u;
	};

	r.get('/users/:handle/career', async (c) => {
		const u = await user(c.get('db'), c.req.param('handle'), c.get('me'));
		const prefs = JSON.parse(u.prefs || '{}') as Record<string, unknown>;
		return c.json(await loadCareer(c.get('db'), c.get('me'), { id: u.id, prefs }));
	});

	r.get('/users/:handle/builds', async (c) => {
		const u = await user(c.get('db'), c.req.param('handle'), c.get('me'));
		const sort = c.req.query('sort') === 'newest' ? 'newest' : 'score';
		return c.json(
			await profileBuilds(c.get('db'), c.get('me'), u, sort, c.req.query('cursor') ?? null)
		);
	});

	r.get('/users/:handle/posts', async (c) => {
		const u = await user(c.get('db'), c.req.param('handle'), c.get('me'));
		return c.json(
			await profilePosts(c.get('db'), c.get('me'), u.id, c.req.query('cursor') ?? null)
		);
	});

	r.get('/users/:handle/feedback', async (c) => {
		const u = await user(c.get('db'), c.req.param('handle'), c.get('me'));
		return c.json(
			await profileFeedback(c.get('db'), c.get('me'), u.id, c.req.query('cursor') ?? null)
		);
	});

	r.get('/me/career', async (c) => {
		const me = requireWriter(c.get('me'));
		return c.json(await loadCareer(c.get('db'), me, { id: me.id, prefs: me.prefs }));
	});

	r.post('/me/career', async (c) => {
		const me = requireWriter(c.get('me'));
		await enforceWriteLimit(c.env, me);
		return c.json(await createEntry(c.env, me, await jsonBody(c.req.raw)), 201);
	});

	r.put('/me/career/order', async (c) => {
		const me = requireWriter(c.get('me'));
		return c.json(await reorder(c.env, me, await jsonBody(c.req.raw)));
	});

	r.put('/me/career/settings', async (c) => {
		const me = requireWriter(c.get('me'));
		return c.json(await saveSettings(c.env, me, await jsonBody(c.req.raw)));
	});

	r.post('/me/career/import', async (c) => {
		const me = requireWriter(c.get('me'));
		await enforceRateLimit(c.env.RL_WRITE, `user:${me.id}`);
		const result = await importEntries(c.env, me, await jsonBody(c.req.raw));
		if (result.saved)
			await recordConsent(c.env, c.req.raw, me.id, 'career_import', 'given', 'import');
		return c.json(result, 201);
	});

	r.patch('/me/career/:id', async (c) => {
		const me = requireWriter(c.get('me'));
		return c.json(await updateEntry(c.env, me, id(c.req.param('id')), await jsonBody(c.req.raw)));
	});

	r.delete('/me/career/:id', async (c) => {
		const me = requireWriter(c.get('me'));
		return c.json(await deleteEntry(c.env, me, id(c.req.param('id'))));
	});

	r.post('/me/career/:id/verify', async (c) => {
		const me = requireWriter(c.get('me'));
		await enforceRateLimit(c.env.RL_WRITE, `user:${me.id}`);
		return c.json(
			await startVerification(c.env, me, id(c.req.param('id')), await jsonBody(c.req.raw))
		);
	});

	r.post('/me/career/:id/verify/confirm', async (c) => {
		const me = requireWriter(c.get('me'));
		await enforceRateLimit(c.env.RL_WRITE, `user:${me.id}`);
		return c.json(
			await confirmVerification(c.env, me, id(c.req.param('id')), await jsonBody(c.req.raw))
		);
	});

	r.get('/suggest/organisations', async (c) => {
		return c.json({ items: await suggestOrganisations(c.get('db'), c.req.query('q') ?? '') });
	});

	return r;
}
