// /c/new: create a community (build-spec › Create community; Key user flow 9). Admins only while
// COMMUNITY_CREATE_OPEN is off; then Builders with 100+ karma and 30+ days, up to 3 owned.
import { env } from 'cloudflare:workers';
import { redirect } from '@sveltejs/kit';
import { Db } from '#lib/server/db.ts';
import { createEligibility } from '#lib/server/content/communities.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url, setHeaders }) => {
	setHeaders({ 'cache-control': 'private, no-store' });
	const me = locals.me;
	if (!me) redirect(303, `/signin?next=${encodeURIComponent(url.pathname)}`);
	const owned = await new Db(env.DB).first<{ n: number }>(
		'SELECT count(*) AS n FROM communities WHERE owner_id = ? AND archived = 0',
		me.id
	);
	return { eligibility: createEligibility(env, me, owned?.n ?? 0), adult: me.ageBand === '18+' };
};
