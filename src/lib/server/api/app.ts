import { Hono } from 'hono';
import { errors, toErrorResponse } from '../errors.ts';
import { ulid } from '../../shared/ulid.ts';

export type ApiEnv = { Bindings: Env };

/**
 * The JSON API, mounted at /api by src/routes/api/[...path]/+server.ts.
 * CSRF, write rate limits and security headers run earlier, in src/hooks.server.ts.
 * One router file per API area gets added here as phases land.
 */
export function createApi() {
	const api = new Hono<ApiEnv>().basePath('/api');

	api.get('/health', (c) => c.json({ ok: true }));

	api.notFound(() => toErrorResponse(errors.notFound(), ulid()));
	api.onError((err) => toErrorResponse(err, ulid()));

	return api;
}
