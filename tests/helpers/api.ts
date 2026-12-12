// Calls the Hono API directly (no SvelteKit hooks, so no CSRF step) with a test env.
import { createApi } from '#lib/server/api/app.ts';
import { waitUntilFor, type TestEnv } from './env.ts';

const app = createApi();

export type Call = (
	method: string,
	path: string,
	opts?: { cookie?: string; body?: unknown; raw?: BodyInit; headers?: Record<string, string> }
) => Promise<Response & { data: () => Promise<any> }>; // eslint-disable-line @typescript-eslint/no-explicit-any

export function apiClient(env: TestEnv): Call {
	return async (method, path, opts = {}) => {
		const headers: Record<string, string> = { ...opts.headers };
		if (opts.cookie) headers.cookie = opts.cookie;
		let body: BodyInit | undefined = opts.raw;
		if (opts.body !== undefined) {
			body = JSON.stringify(opts.body);
			headers['content-type'] = 'application/json';
		}
		if (typeof body === 'string')
			headers['content-length'] = String(new TextEncoder().encode(body).length);
		const req = new Request(`http://localhost:4173/api${path}`, { method, headers, body });
		const res = await app.fetch(req, env, {
			waitUntil: waitUntilFor(env),
			passThroughOnException() {},
			props: {}
		} as unknown as ExecutionContext);
		return Object.assign(res, { data: () => res.clone().json() });
	};
}
