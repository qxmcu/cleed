import { env, waitUntil } from 'cloudflare:workers';
import type { RequestHandler } from './$types';
import { createApi } from '#lib/server/api/app.ts';

const api = createApi();

// Hono reads bindings from `env` and background work from `executionCtx`.
const ctx = {
	waitUntil,
	passThroughOnException() {},
	props: {}
} as unknown as ExecutionContext;

const handle: RequestHandler = ({ request }) => api.fetch(request, env, ctx);

export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const PATCH = handle;
export const DELETE = handle;
