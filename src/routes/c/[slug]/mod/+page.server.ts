import { env } from 'cloudflare:workers';
import { error, fail } from '@sveltejs/kit';
import { Db } from '#lib/server/db.ts';
import { ApiError } from '#lib/server/errors.ts';
import {
	communityAction,
	communityQueue,
	communityScope,
	communityTools
} from '#lib/server/moderation/community.ts';
import { publicModlog } from '#lib/server/moderation/queries.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, url, setHeaders }) => {
	setHeaders({ 'cache-control': 'private, no-store' });
	const db = new Db(env.DB);
	try {
		const scope = await communityScope(db, params.slug, locals.me);
		const [queue, tools, log] = await Promise.all([
			communityQueue(db, scope, url.searchParams.get('after') ?? ''),
			communityTools(db, scope),
			publicModlog(db, url.searchParams, scope.id)
		]);
		return { scope, queue, ...tools, log };
	} catch (problem) {
		if (problem instanceof ApiError)
			error(problem.status, { code: problem.code, message: problem.message });
		throw problem;
	}
};

export const actions: Actions = {
	default: async ({ locals, params, request }) => {
		try {
			const scope = await communityScope(new Db(env.DB), params.slug, locals.me);
			const form = await request.formData();
			await communityAction(env, scope, {
				...Object.fromEntries(form),
				flairs: form.getAll('flairs')
			});
			return { message: 'Saved.' };
		} catch (problem) {
			if (problem instanceof ApiError && problem.status < 500)
				return fail(problem.status, { message: problem.message });
			throw problem;
		}
	}
};
