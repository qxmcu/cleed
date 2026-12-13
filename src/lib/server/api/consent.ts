// Parental consent API (build-spec › API › Consent; Teen path and consent).
import { Hono } from 'hono';
import type { ApiEnv } from './app.ts';
import { jsonBody } from './app.ts';
import { ApiError, errors } from '../errors.ts';
import { enforceRateLimit } from '../ratelimit.ts';
import { clientIp } from '../http.ts';
import { memberEmail } from '../account.ts';
import {
	approve,
	decline,
	parentView,
	parseParentEmail,
	resendRequest,
	waitingView
} from '../consent/teen.ts';

export function consentRoutes() {
	const r = new Hono<ApiEnv>();

	const waitingTeen = (c: { get: (k: 'me') => ApiEnv['Variables']['me'] }) => {
		const me = c.get('me');
		if (!me) throw errors.unauthorized();
		if (me.status !== 'awaiting_parent')
			throw new ApiError(409, 'not_waiting', 'Your account is not waiting for a parent.');
		return me;
	};

	r.get('/consent/waiting', async (c) => {
		const me = waitingTeen(c);
		return c.json({ waiting: await waitingView(c.env, me.id) });
	});

	r.post('/consent/resend', async (c) => {
		const me = waitingTeen(c);
		await enforceRateLimit(c.env.RL_AUTH, `user:${me.id}`);
		const body = await jsonBody<{ email?: unknown }>(c.req.raw);
		const email =
			body.email === undefined
				? null
				: parseParentEmail(body.email, await memberEmail(c.env, me.id));
		return c.json({ waiting: await resendRequest(c.env, me, email) });
	});

	r.get('/consent/:token', async (c) => {
		await enforceRateLimit(c.env.RL_READ_IP, `ip:${clientIp(c.req.raw)}`);
		return c.json(await parentView(c.env, c.req.param('token')));
	});

	r.post('/consent/:token/approve', async (c) => {
		await enforceRateLimit(c.env.RL_AUTH, `ip:${clientIp(c.req.raw)}`);
		const body = await jsonBody<Record<string, unknown>>(c.req.raw);
		return c.json(await approve(c.env, c.req.raw, c.req.param('token'), body));
	});

	r.post('/consent/:token/decline', async (c) => {
		await enforceRateLimit(c.env.RL_AUTH, `ip:${clientIp(c.req.raw)}`);
		return c.json(await decline(c.env, c.req.param('token')));
	});

	return r;
}
