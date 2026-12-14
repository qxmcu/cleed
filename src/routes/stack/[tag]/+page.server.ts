// /stack/:tag: builds using a tool (build-spec › Routes). Public.
import { env } from 'cloudflare:workers';
import { error } from '@sveltejs/kit';
import { Db } from '#lib/server/db.ts';
import { normaliseTag, stackBuilds } from '#lib/server/content/stack.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, locals, setHeaders }) => {
	const tag = normaliseTag(params.tag);
	if (!tag) error(404, { code: 'not_found', message: 'This page wandered off.' });
	setHeaders({ 'cache-control': 'private, no-store' });
	try {
		return { ...(await stackBuilds(new Db(env.DB), locals.me, tag, null)), failed: false };
	} catch (e) {
		console.error(JSON.stringify({ level: 'error', event: 'stack_failed', message: String(e) }));
		return { tag, items: [], nextCursor: null, failed: true };
	}
};
