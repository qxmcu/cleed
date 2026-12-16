// /forms/:id: the author's view of one form (build-spec › Feedback forms).
import { env } from 'cloudflare:workers';
import { error, redirect } from '@sveltejs/kit';
import { ApiError } from '#lib/server/errors.ts';
import { getMyForm } from '#lib/server/forms/forms.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, url, setHeaders }) => {
	setHeaders({ 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex' });
	if (!locals.me) redirect(303, '/signin?next=' + encodeURIComponent(url.pathname));
	try {
		return await getMyForm(env, locals.me, params.id, url.searchParams.get('after'));
	} catch (err) {
		if (err instanceof ApiError && err.status === 404)
			error(404, { code: 'not_found', message: 'This page wandered off.' });
		throw err;
	}
};
