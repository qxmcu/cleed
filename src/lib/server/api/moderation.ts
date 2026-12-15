import { openDmEvidence, decideDm } from '../moderation/dm.ts';
import { Hono } from 'hono';
import type { ApiEnv } from './app.ts';
import { jsonBody } from './app.ts';
import { errors } from '../errors.ts';
import { requireWriter } from '../permissions.ts';
import { enforceWriteLimit } from '../ratelimit.ts';
import {
	changeGrievance,
	changeUser,
	communityChange,
	controls,
	dashboard,
	grievances,
	saveControl,
	saveSource
} from '../moderation/admin.ts';
import {
	appealView,
	confirmTrackA,
	liftTrackA,
	moderate,
	requireAdmin,
	resolveAppeal,
	submitAppeal
} from '../moderation/cases.ts';
import { publicModlog, queue, queueItem, userDetail } from '../moderation/queries.ts';
import { setFeatured } from '../content/landing.ts';
import { communityAction, communityQueue, communityScope } from '../moderation/community.ts';
import { suggest } from '../moderation/review.ts';
import {
	communityItem,
	TRIAGE_FILTERS,
	triageItem,
	triageQueue,
	type TriageFilter
} from '../moderation/triage.ts';
import { ApiError } from '../errors.ts';

const BULK_MAX = 10;

export function moderationRoutes() {
	const r = new Hono<ApiEnv>();
	r.post('/moderation/suggest', async (c) => {
		const member = requireWriter(c.get('me'));
		const { kind, text } = await jsonBody(c.req.raw);
		if (
			(kind !== 'tone' && kind !== 'mature') ||
			typeof text !== 'string' ||
			!text.trim() ||
			text.length > 21000
		)
			throw errors.badRequest();
		await enforceWriteLimit(c.env, member);
		return c.json({ suggest: await suggest(c.env, kind, text) });
	});

	r.post('/moderation/flair/:id', async (c) => {
		const member = requireWriter(c.get('me'));
		const id = c.req.param('id');
		const result = await c.get('db').run(
			`UPDATE posts SET flair = (SELECT suggested_flair FROM ai_labels WHERE id = ?),
				moderation_version = moderation_version + 1
			 WHERE author_id = ? AND status = 'live' AND EXISTS (
				SELECT 1 FROM ai_labels WHERE id = ? AND target = 'post:' || posts.id AND suggested_flair IS NOT NULL
				AND overturned = 0 AND content_version = posts.moderation_version
			 )`,
			id,
			member.id,
			id
		);
		if (!result.meta.changes) throw errors.notFound();
		return c.json({ ok: true });
	});

	r.get('/modlog', async (c) =>
		c.json(await publicModlog(c.get('db'), new URL(c.req.url).searchParams))
	);

	r.get('/appeals/:id', async (c) => {
		const user = c.get('appeal')?.userId ?? c.get('me')?.id;
		if (!user) throw errors.unauthorized();
		return c.json(await appealView(c.get('db'), user, c.req.param('id')));
	});
	r.post('/appeals', async (c) => {
		const appeal = c.get('appeal');
		const user = appeal?.userId ?? c.get('me')?.id;
		if (!user) throw errors.unauthorized();
		const body = await jsonBody(c.req.raw);
		if (typeof body.decision !== 'string') throw errors.badRequest();
		if (appeal && appeal.caseId !== body.decision) throw errors.forbidden();
		return c.json(await submitAppeal(c.env, user, body.decision, body), 201);
	});

	r.get('/communities/:slug/mod/queue', async (c) => {
		const scope = await communityScope(c.get('db'), c.req.param('slug'), c.get('me'));
		return c.json(await communityQueue(c.get('db'), scope, c.req.query('after') ?? ''));
	});
	r.post('/communities/:slug/mod/actions', async (c) => {
		const scope = await communityScope(c.get('db'), c.req.param('slug'), c.get('me'));
		return c.json(await communityAction(c.env, scope, await jsonBody(c.req.raw)), 201);
	});

	// Triage: the grouped queue, one item's full context, and bulk decisions for spam waves.
	r.get('/admin/triage', async (c) => {
		const filter = (c.req.query('filter') ?? 'all') as TriageFilter;
		if (!TRIAGE_FILTERS.includes(filter)) throw errors.badRequest();
		return c.json(await triageQueue(c.get('db'), filter, c.req.query('cursor') ?? null));
	});
	r.get('/admin/triage/item', async (c) =>
		c.json(await triageItem(c.get('db'), requireAdmin(c.get('me')), c.req.query('key') ?? ''))
	);
	r.post('/admin/actions/bulk', async (c) => {
		const actor = requireAdmin(c.get('me'));
		const body = await jsonBody(c.req.raw);
		const targets = Array.isArray(body.targets) ? body.targets : [];
		if (
			!targets.length ||
			targets.length > BULK_MAX ||
			!targets.every((t) => typeof t === 'string')
		)
			throw errors.badRequest(`Pick between 1 and ${BULK_MAX} items.`);
		if (!['approve', 'hold', 'remove'].includes(String(body.action))) throw errors.badRequest();
		const results: { target: string; ok: boolean; message?: string }[] = [];
		for (const target of targets as string[]) {
			try {
				await moderate(c.env, actor, { ...body, target }, (p) => c.executionCtx.waitUntil(p));
				results.push({ target, ok: true });
			} catch (problem) {
				if (!(problem instanceof ApiError)) throw problem;
				results.push({ target, ok: false, message: problem.message });
			}
		}
		return c.json({ results }, 201);
	});
	r.post('/admin/dm/:id/evidence', async (c) =>
		c.json(await openDmEvidence(c.env, c.get('db'), requireAdmin(c.get('me')), c.req.param('id')))
	);
	r.post('/admin/dm/:id/decision', async (c) =>
		c.json(
			await decideDm(
				c.env,
				c.get('db'),
				requireAdmin(c.get('me')),
				c.req.param('id'),
				await jsonBody(c.req.raw)
			),
			201
		)
	);
	r.post('/admin/lift/:id', async (c) =>
		c.json(
			await liftTrackA(
				c.env,
				requireAdmin(c.get('me')),
				c.req.param('id'),
				(await jsonBody(c.req.raw)).reason,
				(p) => c.executionCtx.waitUntil(p)
			)
		)
	);
	// The ⋯ menu's Moderate sheet on posts, comments and profiles: admins get the full decision
	// context; community mods get the community view for content in their community.
	r.get('/mod/item', async (c) => {
		const me = c.get('me');
		if (!me) throw errors.unauthorized();
		const key = c.req.query('key') ?? '';
		c.header('cache-control', 'private, no-store');
		if (me.role === 'admin' && me.status === 'active')
			return c.json(await triageItem(c.get('db'), me, key));
		if (me.status !== 'active') throw errors.forbidden();
		return c.json(await communityItem(c.get('db'), me, key));
	});

	r.get('/admin/metrics', async (c) => c.json(await dashboard(c.env, c.get('db'))));
	r.get('/admin/queue', async (c) =>
		c.json(await queue(c.get('db'), new URL(c.req.url).searchParams))
	);
	r.get('/admin/items/:id', async (c) =>
		c.json(await queueItem(c.get('db'), requireAdmin(c.get('me')), c.req.param('id')))
	);
	r.post('/admin/actions', async (c) =>
		c.json(
			await moderate(c.env, requireAdmin(c.get('me')), await jsonBody(c.req.raw), (p) =>
				c.executionCtx.waitUntil(p)
			),
			201
		)
	);
	r.post('/admin/confirm/:id', async (c) =>
		c.json(
			await confirmTrackA(
				c.env,
				requireAdmin(c.get('me')),
				c.req.param('id'),
				(await jsonBody(c.req.raw)).reason
			)
		)
	);
	r.post('/admin/appeals/resolve', async (c) =>
		c.json(
			await resolveAppeal(c.env, requireAdmin(c.get('me')), await jsonBody(c.req.raw), (p) =>
				c.executionCtx.waitUntil(p)
			)
		)
	);
	r.get('/admin/users/:id', async (c) => {
		const user = await userDetail(c.get('db'), c.req.param('id'));
		if (!user) throw errors.notFound();
		return c.json(user);
	});
	r.patch('/admin/users/:id', async (c) =>
		c.json(
			await changeUser(
				c.env,
				requireAdmin(c.get('me')),
				c.req.param('id'),
				await jsonBody(c.req.raw)
			)
		)
	);
	r.patch('/admin/communities/:id', async (c) =>
		c.json(
			await communityChange(
				c.env,
				requireAdmin(c.get('me')),
				c.req.param('id'),
				await jsonBody(c.req.raw)
			)
		)
	);
	// Feature a build or devlog in the landing page's "Built on Cleed" section, or stop.
	r.put('/admin/posts/:id/featured', async (c) => {
		requireAdmin(c.get('me'));
		const body = (await jsonBody(c.req.raw)) as { on?: unknown };
		if (typeof body.on !== 'boolean') throw errors.badRequest();
		const out = await setFeatured(c.get('db'), c.req.param('id'), body.on);
		if (!out) throw errors.notFound();
		if (out === 'wrong_type')
			throw errors.badRequest('Only builds and devlogs can be featured.', 'feature_type');
		return c.json({ featured: body.on });
	});
	r.get('/admin/controls', async (c) => c.json(await controls(c.get('db'))));
	r.patch('/admin/controls', async (c) =>
		c.json(await saveControl(c.env, requireAdmin(c.get('me')), await jsonBody(c.req.raw)))
	);
	r.get('/admin/news-sources', async (c) =>
		c.json(
			await c
				.get('db')
				.all(
					'SELECT * FROM news_sources WHERE id > ? ORDER BY id LIMIT 25',
					c.req.query('after') ?? ''
				)
		)
	);
	r.post('/admin/news-sources', async (c) =>
		c.json(await saveSource(c.env, requireAdmin(c.get('me')), await jsonBody(c.req.raw)))
	);
	r.get('/admin/grievances/:id', async (c) => {
		const row = await c
			.get('db')
			.first(
				'SELECT id, type, target_url, description, received_at, ack_at, resolved_at, deadline FROM grievances WHERE id = ?',
				c.req.param('id')
			);
		if (!row) throw errors.notFound();
		return c.json(row);
	});
	r.get('/admin/grievances', async (c) =>
		c.json(await grievances(c.get('db'), Number(c.req.query('after'))))
	);
	r.patch('/admin/grievances/:id', async (c) =>
		c.json(
			await changeGrievance(
				c.env,
				requireAdmin(c.get('me')),
				c.req.param('id'),
				await jsonBody(c.req.raw)
			)
		)
	);
	return r;
}
