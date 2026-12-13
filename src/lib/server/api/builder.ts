// /api/builder and /api/me/builder…: the member's Builder tier, the manual-queue request, the
// bio-code and site checks (Key user flow 4) and the repo re-import (Settings › Connections).
import { Hono } from 'hono';
import type { ApiEnv } from './app.ts';
import { jsonBody } from './app.ts';
import { ApiError, errors } from '../errors.ts';
import { clearCookie } from '../http.ts';
import { enforceRateLimit } from '../ratelimit.ts';
import { canWrite } from '../permissions.ts';
import {
	checkCode,
	isMethod,
	latestChecks,
	METHOD_NAMES,
	normaliseTarget,
	runCheck
} from '../content/builder-checks.ts';
import { IMPORT_COOKIE } from '../repo-grant.ts';
import { latestConsent } from '../consent.ts';
import { importableRepos } from '../onboarding.ts';
import { importedRepoUrls, importRepoBuilds } from '../content/repo-import.ts';

export function builderRoutes() {
	const r = new Hono<ApiEnv>();

	const requireMe = (c: { get: (k: 'me') => ApiEnv['Variables']['me'] }) => {
		const me = c.get('me');
		if (!me) throw errors.unauthorized();
		return me;
	};

	r.get('/builder/status', async (c) => {
		const me = requireMe(c);
		const req = await c
			.get('db')
			.first<{ status: string; post_id: string | null; created_at: number }>(
				'SELECT status, post_id, created_at FROM builder_requests WHERE user_id = ? ORDER BY created_at DESC LIMIT 1',
				me.id
			);
		return c.json({
			isBuilder: me.isBuilder,
			request: req ? { status: req.status, postId: req.post_id, createdAt: req.created_at } : null,
			checks: await latestChecks(c.env, me.id)
		});
	});

	// The code to put in a bio or meta tag, before Check now (nothing is stored yet).
	r.post('/me/builder/code', async (c) => {
		const me = requireMe(c);
		const body = await jsonBody<{ method?: unknown; url?: unknown }>(c.req.raw);
		if (!isMethod(body.method)) throw errors.badRequest('Pick how to verify.', 'method');
		const target = typeof body.url === 'string' ? normaliseTarget(body.method, body.url) : null;
		if (!target)
			throw errors.badRequest(
				body.method === 'site'
					? 'Use your site’s https:// address.'
					: `Use your ${METHOD_NAMES[body.method]} profile address.`,
				'url'
			);
		return c.json({
			method: body.method,
			targetUrl: target,
			code: await checkCode(c.env, me.id, body.method, target)
		});
	});

	r.post('/me/builder/checks', async (c) => {
		const me = requireMe(c);
		if (!canWrite(me)) throw errors.forbidden();
		await enforceRateLimit(c.env.RL_WRITE, `user:${me.id}`);
		const body = await jsonBody<{ method?: unknown; url?: unknown; consent?: unknown }>(c.req.raw);
		const check = await runCheck(c.env, c.req.raw, me, {
			method: body.method,
			url: body.url,
			consent: body.consent
		});
		return c.json({ check }, 201);
	});

	// Repo re-import: needs the grant from /auth/<provider>/start?repos=sync.
	r.get('/me/repos', async (c) => {
		const me = requireMe(c);
		const grant = await importableRepos(c.env, c.req.raw, me);
		if (!grant)
			throw new ApiError(410, 'import_expired', 'Check your repos again to see the list.');
		const imported = await importedRepoUrls(c.env, me.id);
		return c.json({
			provider: grant.provider,
			isBuilder: me.isBuilder,
			needsAck: !(await latestConsent(c.env, me.id, 'content_ack')),
			repos: grant.repos.map((repo) => ({
				name: repo.name,
				description: repo.description,
				url: repo.url,
				language: repo.language,
				topics: repo.topics,
				imported: imported.has(repo.url)
			}))
		});
	});

	r.post('/me/repos/import', async (c) => {
		const me = requireMe(c);
		if (!canWrite(me)) throw errors.forbidden();
		await enforceRateLimit(c.env.RL_WRITE, `user:${me.id}`);
		const body = await jsonBody<{ builds?: unknown; contentAck?: unknown }>(c.req.raw);
		const { statements, created, queue } = await importRepoBuilds(
			c.env,
			c.req.raw,
			me,
			body.builds,
			body.contentAck === true
		);
		await c.env.DB.batch(statements);
		const res = c.json({ builds: created, held: queue }, 201);
		res.headers.append('set-cookie', clearCookie(IMPORT_COOKIE));
		return res;
	});

	return r;
}
