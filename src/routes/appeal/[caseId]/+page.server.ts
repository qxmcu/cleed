import { APPEAL_REVIEW_NOTE } from '#lib/shared/policy.ts';
import { env } from 'cloudflare:workers';
import { error, fail } from '@sveltejs/kit';
import { ApiError } from '#lib/server/errors.ts';
import { Db } from '#lib/server/db.ts';
import { appealView, submitAppeal } from '#lib/server/moderation/cases.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, setHeaders }) => {
	setHeaders({ 'cache-control': 'private, no-store' });
	if (!/^[0-9A-Z]{26}$/.test(params.caseId))
		error(404, { code: 'not_found', message: 'This page wandered off.' });
	const user = locals.appeal?.userId ?? locals.me?.id;
	if (!user) return { caseId: params.caseId, decision: null };
	try {
		return {
			caseId: params.caseId,
			decision: await appealView(new Db(env.DB), user, params.caseId)
		};
	} catch (problem) {
		if (problem instanceof ApiError && problem.status === 404)
			error(404, { code: 'not_found', message: 'This page wandered off.' });
		throw problem;
	}
};

export const actions: Actions = {
	default: async ({ locals, params, request }) => {
		const user = locals.appeal?.userId ?? locals.me?.id;
		if (!user) return fail(401, { message: 'Sign in to appeal.' });
		if (locals.appeal && locals.appeal.caseId !== params.caseId)
			return fail(403, { message: 'You don’t have access to this.' });
		try {
			await submitAppeal(env, user, params.caseId, Object.fromEntries(await request.formData()));
			return { message: APPEAL_REVIEW_NOTE };
		} catch (problem) {
			if (problem instanceof ApiError && problem.status < 500)
				return fail(problem.status, { message: problem.message });
			throw problem;
		}
	}
};
