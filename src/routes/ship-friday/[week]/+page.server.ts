// Ship Friday results for one week (build-spec › Routes: /ship-friday/:week).
import { env } from 'cloudflare:workers';
import { error, redirect } from '@sveltejs/kit';
import { Db } from '#lib/server/db.ts';
import { loadResults } from '#lib/server/ship-friday-route.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, locals }) => {
	const db = new Db(env.DB);
	const res = await loadResults(db, locals.me, params.week);
	if (!res || res.future) error(404, { code: 'not_found', message: 'This page wandered off.' });
	if (res.current) redirect(307, '/ship-friday');
	return { results: res };
};
