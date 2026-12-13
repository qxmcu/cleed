// /c: communities directory (build-spec › Communities directory). Public.
import { env } from 'cloudflare:workers';
import { Db } from '#lib/server/db.ts';
import { listCommunities } from '#lib/server/content/communities.ts';
import { COMMUNITY_SORTS, type CommunitySort } from '#lib/shared/communities.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url, setHeaders }) => {
	setHeaders({ 'cache-control': 'private, no-store' });
	const asked = url.searchParams.get('sort') ?? 'active';
	const sort: CommunitySort = (COMMUNITY_SORTS as readonly string[]).includes(asked)
		? (asked as CommunitySort)
		: 'active';
	const q = (url.searchParams.get('q') ?? '').slice(0, 40);
	const category = url.searchParams.get('category') ?? '';
	try {
		const result = await listCommunities(
			env,
			new Db(env.DB, env.APP_ENV === 'development'),
			locals.me,
			{
				q,
				sort,
				category,
				cursor: null
			}
		);
		return { q, sort, category, result, failed: false, signedIn: !!locals.me };
	} catch (e) {
		console.error(
			JSON.stringify({ level: 'error', event: 'communities_failed', message: String(e) })
		);
		return { q, sort, category, result: null, failed: true, signedIn: !!locals.me };
	}
};
