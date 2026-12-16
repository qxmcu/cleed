import { Hono } from 'hono';
import { errors, toErrorResponse } from '../errors.ts';
import { ulid } from '../../shared/ulid.ts';
import { Db } from '../db.ts';
import { loadSession, sessionTokenFrom, type SessionUser } from '../auth/session.ts';
import { requestUsers } from './context.ts';
import { meRoutes } from './me.ts';
import { onboardingRoutes } from './onboarding.ts';
import { postRoutes } from './posts.ts';
import { commentRoutes } from './comments.ts';
import { socialRoutes } from './social.ts';
import { mediaRoutes } from './media.ts';
import { notificationRoutes } from './notifications.ts';
import { jobRoutes } from './jobs.ts';
import { builderRoutes } from './builder.ts';
import { reportRoutes } from './reports.ts';
import { buildRoutes } from './builds.ts';
import { loadAppealSession, type AppealSession } from '../auth/appeal-session.ts';
import { appealRouteAllowed } from '../moderation/policy.ts';
import { requireAdmin } from '../moderation/cases.ts';
import { moderationRoutes } from './moderation.ts';
import { profileRoutes } from './profile.ts';
import { searchRoutes } from './search.ts';
import { consentRoutes } from './consent.ts';
import { accountRoutes } from './account.ts';
import { legalRoutes } from './legal.ts';
import { newsRoutes } from './news.ts';
import { communityRoutes } from './communities.ts';
import { discoverRoutes } from './discover.ts';
import { groupRoutes } from './groups.ts';
import { dmRoutes } from './dm.ts';
import { formRoutes } from './forms.ts';
import { storageKind, uploadsEnabled } from '../media/store.ts';
import { adminFresh, reauthRequired } from '../auth/admin-fresh.ts';

export type ApiEnv = {
	Bindings: Env;
	Variables: { me: SessionUser | null; appeal: AppealSession | null; db: Db };
};

/**
 * The JSON API, mounted at /api by src/routes/api/[...path]/+server.ts.
 * CSRF, write rate limits and security headers run earlier, in src/hooks.server.ts.
 */
export function createApi() {
	const api = new Hono<ApiEnv>().basePath('/api');

	api.use('*', async (c, next) => {
		const db = new Db(c.env.DB, c.env.APP_ENV === 'development');
		c.set('db', db);
		const appeal = await loadAppealSession(c.env, db, c.req.raw);
		c.set('appeal', appeal);
		const path = c.req.path.replace(/\/$/, '');
		if (appeal && !appealRouteAllowed(path, c.req.method, appeal.caseId)) throw errors.forbidden();
		const known = requestUsers.get(c.req.raw);
		c.set(
			'me',
			appeal
				? null
				: known !== undefined
					? known
					: await loadSession(c.env, db, sessionTokenFrom(c.req.raw))
		);
		if (/^\/api\/admin(?:\/|$)/.test(path)) {
			requireAdmin(c.get('me'));
			// Admin tools need a sign-in within the last 24 hours (auth/admin-fresh.ts).
			if (!adminFresh(c.get('me')!)) throw reauthRequired();
			c.header('cache-control', 'private, no-store');
		}
		if (appeal || /^\/api\/appeals(?:\/|$)/.test(path))
			c.header('cache-control', 'private, no-store');
		await next();
		if (c.env.APP_ENV === 'development') c.header('x-rows-read', String(db.rowsRead));
	});

	// Which image storage is configured (names only, never values), so a deploy can be checked.
	api.get('/health', (c) =>
		c.json({ ok: true, media: storageKind(c.env) ?? 'off', uploads: uploadsEnabled(c.env) })
	);
	api.route('/', meRoutes());
	api.route('/', onboardingRoutes());
	api.route('/', postRoutes());
	api.route('/', commentRoutes());
	api.route('/', socialRoutes());
	api.route('/', mediaRoutes());
	api.route('/', notificationRoutes());
	api.route('/', jobRoutes());
	api.route('/', builderRoutes());
	api.route('/', reportRoutes());
	api.route('/', buildRoutes());
	api.route('/', profileRoutes());
	api.route('/', moderationRoutes());
	api.route('/', searchRoutes());
	api.route('/', newsRoutes());
	api.route('/', communityRoutes());
	api.route('/', dmRoutes());
	api.route('/', formRoutes());
	api.route('/', discoverRoutes());
	api.route('/', groupRoutes());
	api.route('/', consentRoutes());
	api.route('/', accountRoutes());
	api.route('/', legalRoutes());

	api.notFound(() => toErrorResponse(errors.notFound(), ulid()));
	api.onError((err) => toErrorResponse(err, ulid()));

	return api;
}

/** Reads a JSON body or throws a 400 in the standard shape. Bodies over 64 KB are refused. */
export async function jsonBody<T = Record<string, unknown>>(req: Request): Promise<T> {
	const len = Number(req.headers.get('content-length') ?? 0);
	if (len > 65_536) throw errors.badRequest('That request is too large.', 'too_large');
	try {
		const text = await req.text();
		if (text.length > 65_536) throw new Error('too large');
		const body = JSON.parse(text) as unknown;
		if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('not an object');
		return body as T;
	} catch {
		throw errors.badRequest();
	}
}
