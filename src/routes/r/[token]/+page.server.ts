// /r/:token: a feedback report its author chose to share (view-only, never indexed).
import { env } from 'cloudflare:workers';
import { error } from '@sveltejs/kit';
import { ApiError } from '#lib/server/errors.ts';
import { sharedReport } from '#lib/server/forms/forms.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, setHeaders }) => {
	setHeaders({ 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex' });
	try {
		return { report: await sharedReport(env, params.token) };
	} catch (err) {
		if (err instanceof ApiError && err.status === 404)
			error(404, { code: 'not_found', message: 'This page wandered off.' });
		throw err;
	}
};
