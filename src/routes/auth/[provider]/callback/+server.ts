import { env, waitUntil } from 'cloudflare:workers';
import { error } from '@sveltejs/kit';
import { oauthCallback } from '#lib/server/auth/oauth.ts';
import { isProvider } from '#lib/server/auth/providers.ts';
import { rotateCsrfOnSignIn } from '#lib/server/csrf.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ request, params }) => {
	if (!isProvider(params.provider))
		error(404, { code: 'not_found', message: 'This page wandered off.' });
	return rotateCsrfOnSignIn(await oauthCallback(env, request, params.provider, waitUntil));
};
