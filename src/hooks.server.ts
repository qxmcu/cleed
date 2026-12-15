import { env, waitUntil } from 'cloudflare:workers';
import type { Handle, HandleServerError } from '@sveltejs/kit/hooks';
import { CSRF_COOKIE, CSRF_HEADER, assertCsrf, newCsrfToken } from '#lib/server/csrf.ts';
import { errors, toErrorResponse } from '#lib/server/errors.ts';
import { applySecurityHeaders } from '#lib/server/headers.ts';
import { enforceRateLimit } from '#lib/server/ratelimit.ts';
import { sha256Hex } from '#lib/server/keys.ts';
import { DEFAULT_THEME, THEME_COOKIE, parseTheme } from '#lib/shared/theme.ts';
import { ulid } from '#lib/shared/ulid.ts';
import {
	SESSION_COOKIE,
	SESSION_TTL_MS,
	loadSession,
	sessionHash,
	sessionTokenFrom
} from '#lib/server/auth/session.ts';
import { consentOutcome } from '#lib/server/account.ts';
import { Db } from '#lib/server/db.ts';
import { requestUsers } from '#lib/server/api/context.ts';
import { APPEAL_COOKIE, loadAppealSession } from '#lib/server/auth/appeal-session.ts';
import { appealRouteAllowed } from '#lib/server/moderation/policy.ts';
import { loadShellUser } from '#lib/server/shell.ts';
import { legacyRedirect } from '#lib/server/legacy-host.ts';
import { mediaPath, serveMedia } from '#lib/server/media/serve.ts';
import { adminFresh, adminReauthUrl, reauthRequired } from '#lib/server/auth/admin-fresh.ts';

// Paths a member who hasn't finished onboarding may still open.
const ONBOARDING_OPEN = /^\/(onboarding|auth|api|legal|signin|consent|appeal|_app|dev)(\/|$)/;

// Paths a member whose account is scheduled for deletion may still open (Cancel deletion lives
// at /settings/delete).
const DELETING_OPEN = /^\/(settings\/delete|auth|api|legal|signin|_app)(\/|$)/;

// Endpoints that authenticate with their own signature instead of the CSRF token.
const CSRF_EXEMPT = new Set(['/api/ingest', '/api/telegram/webhook']);
const isJob = (path: string) => path.startsWith('/api/jobs/');
const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);
// Pages that end an appeal-only session when opened (sign in again, or read the rules).
const APPEAL_EXIT = /^\/(signin|auth\/[a-z]+\/start|legal(\/[a-z-]+)?|)$/;

export const handle: Handle = async ({ event, resolve }) => {
	event.locals.requestId = ulid();
	const { request, url, cookies } = event;

	// Uploaded images (MEDIA_ORIGIN, /media/...): served before anything that could set a cookie.
	if (mediaPath(env, url) !== null) return serveMedia(env, request, waitUntil);

	const moved = legacyRedirect(url, request.method, env.PUBLIC_ORIGIN);
	if (moved) return moved;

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
	event.locals.consentOutcome = null;

	try {
		if (!SAFE.has(request.method)) {
			// Writes are limited per signed-in browser (30 a minute), with a much higher ceiling per
			// network, so people sharing school or event wifi don't use up each other's limit.
			const ip = request.headers.get('cf-connecting-ip') ?? 'unknown';
			const token = sessionTokenFrom(request);
			if (token) {
				await enforceRateLimit(env.RL_WRITE, `session:${await sha256Hex(token)}`);
				await enforceRateLimit(env.RL_READ_IP, `write-ip:${ip}`);
			} else await enforceRateLimit(env.RL_WRITE, `ip:${ip}`);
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
	let appeal = await loadAppealSession(env, db, request);
	const path = url.pathname.replace(/\/$/, '') || '/';
	if (appeal && !appealRouteAllowed(path, request.method, appeal.caseId)) {
		// Leaving the appeal for sign-in or the legal pages ends the appeal-only session instead of
		// trapping the browser for 30 minutes.
		if (SAFE.has(request.method) && APPEAL_EXIT.test(path)) {
			cookies.delete(APPEAL_COOKIE, { path: '/', secure: true, httpOnly: true, sameSite: 'lax' });
			appeal = null;
		} else if (
			SAFE.has(request.method) &&
			!path.startsWith('/api/') &&
			!path.endsWith('/__data.json')
		) {
			// Any other page goes back to the decision instead of a bare 403 (6·L7).
			return applySecurityHeaders(
				new Response(null, { status: 303, headers: { location: '/appeal/' + appeal.caseId } })
			);
		} else {
			return applySecurityHeaders(toErrorResponse(errors.forbidden(), event.locals.requestId));
		}
	}
	event.locals.appeal = appeal;
	const sessionToken = sessionTokenFrom(request);
	const me = appeal ? null : await loadSession(env, db, sessionToken);
	// A session cookie with no session: was it a teen account the parent declined?
	if (!me && !appeal && sessionToken && !url.pathname.startsWith('/api/')) {
		const sid = await sessionHash(env, sessionToken);
		const outcome = sid ? await consentOutcome(env, sid) : null;
		if (outcome) {
			event.locals.consentOutcome = outcome;
			cookies.delete(SESSION_COOKIE, { path: '/', secure: true, httpOnly: true, sameSite: 'lax' });
		}
	}
	if (/^\/admin(?:\/|$)/.test(path) && (!me || me.role !== 'admin' || me.status !== 'active')) {
		return applySecurityHeaders(
			toErrorResponse(me ? errors.forbidden() : errors.unauthorized(), event.locals.requestId)
		);
	}
	// Admin pages also need an OAuth sign-in within the last 24 hours (auth/admin-fresh.ts).
	if (/^\/admin(?:\/|$)/.test(path) && me && !adminFresh(me)) {
		if (SAFE.has(request.method) && !path.endsWith('/__data.json'))
			return applySecurityHeaders(
				new Response(null, {
					status: 303,
					headers: { location: adminReauthUrl(url.pathname + url.search) }
				})
			);
		return applySecurityHeaders(toErrorResponse(reauthRequired(), event.locals.requestId));
	}
	event.locals.me = me;
	requestUsers.set(request, me);
	// Sliding expiry: when the session row was renewed, renew the cookie too, so daily members
	// aren't signed out 30 days after sign-in.
	if (me?.sessionRenewed && sessionToken) {
		cookies.set(SESSION_COOKIE, sessionToken, {
			path: '/',
			httpOnly: true,
			secure: true,
			sameSite: 'lax',
			maxAge: SESSION_TTL_MS / 1000
		});
	}
	if (me && !url.pathname.startsWith('/api/')) {
		event.locals.user = await loadShellUser(env, db, me);
		if (me.status === 'deleting' && !DELETING_OPEN.test(url.pathname)) {
			return applySecurityHeaders(
				new Response(null, { status: 302, headers: { location: '/settings/delete' } })
			);
		}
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
	// On a new device a member gets the theme saved on their account.
	const accountTheme = me?.theme && me.theme !== 'system' ? me.theme : null;
	const theme = savedTheme
		? parseTheme(savedTheme)
		: me
			? (accountTheme ?? DEFAULT_THEME)
			: 'system';
	event.locals.theme = theme;
	const response = await resolve(event, {
		transformPageChunk: ({ html }) =>
			html
				.replace('%cleed.theme%', theme)
				.replace('%cleed.motion%', me?.prefs.reduceMotion ? 'true' : 'false')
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
