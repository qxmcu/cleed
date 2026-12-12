import { Hono } from 'hono';

export type ApiEnv = { Bindings: Env };

/**
 * The JSON API, mounted at /api by src/routes/api/[...path]/+server.ts.
 * One router file per API area gets added here as phases land.
 */
export function createApi() {
	const api = new Hono<ApiEnv>().basePath('/api');

	api.get('/health', (c) => c.json({ ok: true }));

	return api;
}
