// /api/news and /api/ingest (build-spec › API › News). Reading is public except For you.
// /api/ingest is called only by the news job in GitHub Actions, signed with JOBS_HMAC_KEY
// (HMAC of "<timestamp>.POST./api/ingest.<body>", 5-minute window).
import { Hono } from 'hono';
import type { ApiEnv } from './app.ts';
import { jsonBody } from './app.ts';
import { errors } from '../errors.ts';
import { enforceRateLimit } from '../ratelimit.ts';
import { requireWriter } from '../permissions.ts';
import { SIG_HEADER, TS_HEADER, verifyJob } from '../jobs.ts';
import { NEWS_TABS, type NewsTab } from '../../shared/news.ts';
import { ingest, parseBatch } from '../news/ingest.ts';
import { bookmarkNews, lessLikeThis, listNews, newsItem, syncReads } from '../news/feed.ts';

const ID = /^[0-9A-HJKMNP-TV-Z]{26}$/;

export function newsRoutes() {
	const r = new Hono<ApiEnv>();

	r.get('/news', async (c) => {
		await enforceRateLimit(
			c.env.RL_READ_IP,
			'ip:' + (c.req.header('cf-connecting-ip') ?? 'unknown')
		);
		const me = c.get('me');
		const tab = (c.req.query('tab') ?? (me ? 'for-you' : 'latest')) as NewsTab;
		if (!NEWS_TABS.includes(tab)) throw errors.badRequest();
		c.header('cache-control', 'private, no-store');
		return c.json(
			await listNews(c.get('db'), me, {
				tab,
				topic: c.req.query('topic') ?? '',
				cursor: c.req.query('cursor') ?? null
			})
		);
	});

	r.get('/news/:id', async (c) => {
		const id = c.req.param('id');
		if (!ID.test(id)) throw errors.notFound();
		const page = await newsItem(c.get('db'), c.get('me'), id);
		if (!page) throw errors.notFound();
		return c.json(page);
	});

	r.post('/news/:id/less-like-this', async (c) => {
		const me = requireWriter(c.get('me'));
		const id = c.req.param('id');
		if (!ID.test(id)) throw errors.notFound();
		return c.json(await lessLikeThis(c.env, me, id));
	});

	r.post('/news/:id/bookmark', async (c) => {
		const me = requireWriter(c.get('me'));
		const id = c.req.param('id');
		if (!ID.test(id)) throw errors.notFound();
		const body = await jsonBody<{ on?: unknown }>(c.req.raw);
		if (typeof body.on !== 'boolean') throw errors.badRequest();
		return c.json(await bookmarkNews(c.env, me, id, body.on));
	});

	r.post('/news/reads', async (c) => {
		const me = c.get('me');
		if (!me) throw errors.unauthorized();
		return c.json(await syncReads(c.env, me, await jsonBody(c.req.raw)));
	});

	r.post('/ingest', async (c) => {
		const raw = await c.req.text();
		const ok = await verifyJob(c.env.JOBS_HMAC_KEY, {
			method: 'POST',
			path: '/api/ingest',
			ts: c.req.header(TS_HEADER),
			sig: c.req.header(SIG_HEADER),
			body: raw
		});
		if (!ok) throw errors.forbidden();
		let parsed: unknown;
		try {
			parsed = JSON.parse(raw);
		} catch {
			throw errors.badRequest();
		}
		return c.json(await ingest(c.env, parseBatch(parsed)));
	});

	return r;
}
