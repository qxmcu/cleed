// Admin › Queue: the triage list and the selected item's full context, server-rendered so the
// first decision is on screen with no extra round trip (?item=<key> opens a given item).
import { env } from 'cloudflare:workers';
import { error } from '@sveltejs/kit';
import { Db } from '#lib/server/db.ts';
import { ApiError } from '#lib/server/errors.ts';
import { requireAdmin } from '#lib/server/moderation/cases.ts';
import {
	TRIAGE_FILTERS,
	triageItem,
	triageQueue,
	type TriageFilter
} from '#lib/server/moderation/triage.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url, setHeaders }) => {
	setHeaders({ 'cache-control': 'private, no-store' });
	const admin = requireAdmin(locals.me);
	const db = new Db(env.DB, env.APP_ENV === 'development');
	const requested = url.searchParams.get('filter') ?? 'all';
	const filter: TriageFilter = (TRIAGE_FILTERS as readonly string[]).includes(requested)
		? (requested as TriageFilter)
		: 'all';
	const queue = await triageQueue(db, filter, null);
	const key = url.searchParams.get('item') ?? queue.items[0]?.key ?? null;
	let item = null;
	if (key) {
		try {
			item = await triageItem(db, admin, key);
		} catch (problem) {
			if (!(problem instanceof ApiError && problem.status === 404)) throw problem;
			if (url.searchParams.has('item'))
				error(404, { code: 'not_found', message: 'This item was handled or deleted.' });
		}
	}
	return { queue, item };
};
