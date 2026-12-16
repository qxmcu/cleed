// /f/:slug: a build's feedback form. Anyone with the link can answer (build-spec › Feedback
// forms); visitors pass a human check, members answer once. Never indexed.
import { env } from 'cloudflare:workers';
import { error } from '@sveltejs/kit';
import { ApiError } from '#lib/server/errors.ts';
import { formHumanCheck, getPublicForm } from '#lib/server/forms/forms.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, locals, setHeaders }) => {
	setHeaders({ 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex' });
	try {
		const form = await getPublicForm(env, locals.me, params.slug);
		return { form, humanCheck: form.humanCheck ? formHumanCheck(env, locals.me) : null };
	} catch (err) {
		if (err instanceof ApiError && err.status === 404)
			error(404, { code: 'not_found', message: 'This page wandered off.' });
		throw err;
	}
};
