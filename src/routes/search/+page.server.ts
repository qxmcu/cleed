// /search?q=&type= (build-spec › Search). Server-rendered; results are never indexed.
import { env } from 'cloudflare:workers';
import { Db } from '#lib/server/db.ts';
import { search, SEARCH_TYPES, type SearchType } from '#lib/server/content/search.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url, setHeaders }) => {
	setHeaders({ 'cache-control': 'private, no-store' });
	const q = (url.searchParams.get('q') ?? '').trim().slice(0, 100);
	const requested = url.searchParams.get('type') ?? 'top';
	const type: SearchType = (SEARCH_TYPES as readonly string[]).includes(requested)
		? (requested as SearchType)
		: 'top';
	if (!q) return { q, type, result: null, error: false };
	try {
		const result = await search(
			new Db(env.DB, env.APP_ENV === 'development'),
			locals.me,
			q,
			type,
			null
		);
		return { q, type, result, error: false };
	} catch (e) {
		console.error(JSON.stringify({ level: 'error', event: 'search_failed', message: String(e) }));
		return { q, type, result: null, error: true };
	}
};
