// Public legal forms (build-spec › Legal checkpoints 13 and 14) and the transparency report.
import { Hono } from 'hono';
import type { ApiEnv } from './app.ts';
import { jsonBody } from './app.ts';
import { enforceRateLimit } from '../ratelimit.ts';
import { clientIp } from '../http.ts';
import { alertAdmins, fileCopyright, fileGrievance } from '../legal/grievances.ts';
import { transparencyReport } from '../legal/transparency.ts';

export function legalRoutes() {
	const r = new Hono<ApiEnv>();

	r.post('/grievances', async (c) => {
		await enforceRateLimit(c.env.RL_AUTH, `ip:${clientIp(c.req.raw)}`);
		const filed = await fileGrievance(c.env, await jsonBody(c.req.raw));
		c.executionCtx.waitUntil(alertAdmins(c.env, filed).catch(() => undefined));
		return c.json({ id: filed.id }, 201);
	});

	r.post('/copyright-notices', async (c) => {
		await enforceRateLimit(c.env.RL_AUTH, `ip:${clientIp(c.req.raw)}`);
		const filed = await fileCopyright(c.env, await jsonBody(c.req.raw));
		c.executionCtx.waitUntil(alertAdmins(c.env, filed).catch(() => undefined));
		return c.json({ id: filed.id }, 201);
	});

	r.get('/transparency', async (c) => {
		await enforceRateLimit(c.env.RL_READ_IP, `ip:${clientIp(c.req.raw)}`);
		return c.json({ months: await transparencyReport(c.env) });
	});

	return r;
}
