import { env } from 'cloudflare:workers';
import type { Handle, HandleServerError } from '@sveltejs/kit/hooks';
import { CSRF_COOKIE, CSRF_HEADER, assertCsrf, newCsrfToken } from '#lib/server/csrf.ts';
import { toErrorResponse } from '#lib/server/errors.ts';
import { applySecurityHeaders } from '#lib/server/headers.ts';
import { enforceRateLimit } from '#lib/server/ratelimit.ts';
import { THEME_COOKIE, parseTheme } from '#lib/shared/theme.ts';
import { ulid } from '#lib/shared/ulid.ts';

// Endpoints that authenticate with their own signature instead of the CSRF token.
const CSRF_EXEMPT = new Set(['/api/ingest', '/api/telegram/webhook']);
const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

export const handle: Handle = async ({ event, resolve }) => {
	event.locals.requestId = ulid();
	const { request, url, cookies } = event;

	let token = cookies.get(CSRF_COOKIE);
	if (!token) {
		token = newCsrfToken();
		// __Host- cookies must be Secure; browsers allow that on http://localhost too.
		cookies.set(CSRF_COOKIE, token, { path: '/', httpOnly: true, sameSite: 'lax', secure: true });
	}
	event.locals.csrfToken = token;
	event.locals.user = null;

	try {
		if (!SAFE.has(request.method)) {
			const ip = request.headers.get('cf-connecting-ip') ?? 'unknown';
			await enforceRateLimit(env.RL_WRITE, `ip:${ip}`);
			if (!CSRF_EXEMPT.has(url.pathname)) {
				let submitted = request.headers.get(CSRF_HEADER);
				const type = request.headers.get('content-type') ?? '';
				if (
					!submitted &&
					(type.startsWith('application/x-www-form-urlencoded') ||
						type.startsWith('multipart/form-data'))
				) {
					const field = (await request.clone().formData()).get('_csrf');
					submitted = typeof field === 'string' ? field : null;
				}
				assertCsrf({
					method: request.method,
					origin: request.headers.get('origin'),
					expectedOrigin: url.origin,
					cookieToken: cookies.get(CSRF_COOKIE),
					submitted
				});
			}
		}
	} catch (err) {
		return applySecurityHeaders(toErrorResponse(err, event.locals.requestId));
	}

	const theme = parseTheme(cookies.get(THEME_COOKIE));
	event.locals.theme = theme;
	const response = await resolve(event, {
		transformPageChunk: ({ html }) => html.replace('%cleed.theme%', theme)
	});
	return applySecurityHeaders(response);
};

export const handleError: HandleServerError = (input) => {
	const errorId = input.event.locals.requestId ?? ulid();
	if (input.kind === 'unknown') {
		console.error(
			JSON.stringify({
				level: 'error',
				errorId,
				path: input.event.url.pathname,
				message: String(input.error)
			})
		);
		return { message: "Something broke on our side. It's been logged.", code: 'internal', errorId };
	}
	if (input.kind === 'app') return { ...input.error, errorId };
	const status = input.error.status;
	const code =
		status === 404
			? 'not_found'
			: status === 403
				? 'forbidden'
				: status === 401
					? 'signed_out'
					: 'error';
	return { code, errorId };
};
