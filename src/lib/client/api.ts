// Browser calls to /api: JSON in and out, the CSRF token from the layout data, and the
// standard error shape ({ error: { code, message } }) turned into a plain result.
import { page } from '$app/state';

export type ApiResult<T> =
	| { ok: true; status: number; data: T; headers: Headers }
	| {
			ok: false;
			status: number;
			code: string;
			message: string;
			/** The input the error is about, when the server names one. */
			field?: string;
			/** One problem per input, when the server lists several. */
			issues?: { field: string; message: string }[];
			headers: Headers;
	  };

export async function api<T = Record<string, unknown>>(
	path: string,
	opts: {
		method?: string;
		body?: unknown;
		raw?: BodyInit;
		headers?: Record<string, string>;
		/** Lets the request finish after the page closes (pending moderation actions). */
		keepalive?: boolean;
	} = {}
): Promise<ApiResult<T>> {
	const method = opts.method ?? (opts.body !== undefined || opts.raw ? 'POST' : 'GET');
	const headers: Record<string, string> = { accept: 'application/json', ...opts.headers };
	if (method !== 'GET') headers['x-csrf-token'] = String(page.data.csrfToken ?? '');
	let body = opts.raw;
	if (opts.body !== undefined) {
		headers['content-type'] = 'application/json';
		body = JSON.stringify(opts.body);
	}
	let res: Response;
	try {
		res = await fetch(`/api${path}`, {
			method,
			headers,
			body,
			credentials: 'same-origin',
			keepalive: opts.keepalive
		});
	} catch {
		return {
			ok: false,
			status: 0,
			code: 'offline',
			message: "You're offline. Try again when you're back.",
			headers: new Headers()
		};
	}
	const json = (await res.json().catch(() => null)) as {
		error?: {
			code: string;
			message: string;
			field?: string;
			issues?: { field: string; message: string }[];
		};
	} | null;
	if (res.ok) return { ok: true, status: res.status, data: json as T, headers: res.headers };
	return {
		ok: false,
		status: res.status,
		code: json?.error?.code ?? 'internal',
		message: json?.error?.message ?? "Something broke on our side. It's been logged.",
		field: json?.error?.field,
		issues: json?.error?.issues,
		headers: res.headers
	};
}
