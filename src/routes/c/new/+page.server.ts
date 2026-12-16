// /c/new: create a community (build-spec › Create community; Key user flow 9). Any member who
// can post: one a day, up to 3 owned.
import { env } from 'cloudflare:workers';
import { redirect } from '@sveltejs/kit';
import { Db } from '#lib/server/db.ts';
import { createEligibility, ownedBy } from '#lib/server/content/communities.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url, setHeaders }) => {
	setHeaders({ 'cache-control': 'private, no-store' });
	const me = locals.me;
	if (!me) redirect(303, `/signin?next=${encodeURIComponent(url.pathname)}`);
	const owned = await ownedBy(new Db(env.DB), me);
	return { eligibility: createEligibility(me, owned), adult: me.ageBand === '18+' };
};
