import { env } from 'cloudflare:workers';
import type { Handle, HandleServerError } from '@sveltejs/kit/hooks';
import { CSRF_COOKIE, CSRF_HEADER, assertCsrf, newCsrfToken } from '#lib/server/csrf.ts';
import { errors, toErrorResponse } from '#lib/server/errors.ts';
import { applySecurityHeaders } from '#lib/server/headers.ts';
import { enforceRateLimit } from '#lib/server/ratelimit.ts';
import { DEFAULT_THEME, THEME_COOKIE, parseTheme } from '#lib/shared/theme.ts';
import { ulid } from '#lib/shared/ulid.ts';
import { loadSession, sessionTokenFrom } from '#lib/server/auth/session.ts';
import { Db } from '#lib/server/db.ts';
import { requestUsers } from '#lib/server/api/context.ts';
import { loadAppealSession } from '#lib/server/auth/appeal-session.ts';
import { appealRouteAllowed } from '#lib/server/moderation/policy.ts';
import { loadShellUser } from '#lib/server/shell.ts';

// Paths a member who hasn't finished onboarding may still open.
const ONBOARDING_OPEN = /^\/(onboarding|auth|api|legal|signin|consent|appeal|_app|dev)(\/|$)/;

// Endpoints that authenticate with their own signature instead of the CSRF token.
const CSRF_EXEMPT = new Set(['/api/ingest', '/api/telegram/webhook']);
const isJob = (path: string) => path.startsWith('/api/jobs/');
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
	event.locals.me = null;
	event.locals.appeal = null;

	try {
		if (!SAFE.has(request.method)) {
			const ip = request.headers.get('cf-connecting-ip') ?? 'unknown';
			await enforceRateLimit(env.RL_WRITE, `ip:${ip}`);
			if (!CSRF_EXEMPT.has(url.pathname) && !isJob(url.pathname)) {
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

	const db = new Db(env.DB, env.APP_ENV === 'development');
	const appeal = await loadAppealSession(env, db, request);
	event.locals.appeal = appeal;
	const path = url.pathname.replace(/\/$/, '') || '/';
	if (appeal && !appealRouteAllowed(path, request.method, appeal.caseId)) {
		return applySecurityHeaders(toErrorResponse(errors.forbidden(), event.locals.requestId));
	}
	const me = appeal ? null : await loadSession(env, db, sessionTokenFrom(request));
	if (/^\/admin(?:\/|$)/.test(path) && (!me || me.role !== 'admin' || me.status !== 'active')) {
		return applySecurityHeaders(
			toErrorResponse(me ? errors.forbidden() : errors.unauthorized(), event.locals.requestId)
		);
	}
	event.locals.me = me;
	requestUsers.set(request, me);
	if (me && !url.pathname.startsWith('/api/')) {
		event.locals.user = await loadShellUser(env, db, me);
		if (me.status === 'onboarding' && !ONBOARDING_OPEN.test(url.pathname)) {
			return applySecurityHeaders(
				new Response(null, {
					status: 302,
					headers: { location: `/onboarding/${Math.min(Math.max(me.onboardingStep, 1), 5)}` }
				})
			);
		}
	}

	// A visitor who never picked a theme follows their device (System); members default to Dark.
	const savedTheme = cookies.get(THEME_COOKIE);
	const theme = savedTheme ? parseTheme(savedTheme) : me ? DEFAULT_THEME : 'system';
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
