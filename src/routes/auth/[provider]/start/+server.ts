import { env } from 'cloudflare:workers';
import { error } from '@sveltejs/kit';
import { startOAuth } from '#lib/server/auth/oauth.ts';
import { isProvider } from '#lib/server/auth/providers.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ request, params }) => {
	if (!isProvider(params.provider))
		error(404, { code: 'not_found', message: 'This page wandered off.' });
	return startOAuth(env, request, params.provider);
};
