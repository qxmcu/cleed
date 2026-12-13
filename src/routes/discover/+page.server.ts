// Build discovery (docs/last-minute-add-ons.md, item 10): the leaderboard of listed builds.
import { env } from 'cloudflare:workers';
import { Db } from '#lib/server/db.ts';
import { listDiscover } from '#lib/server/content/discover.ts';
import { DISCOVER_PERIODS, type DiscoverPeriod } from '#lib/shared/discover.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	const raw = url.searchParams.get('period') ?? 'today';
	const period = (DISCOVER_PERIODS.map(([p]) => p) as string[]).includes(raw)
		? (raw as DiscoverPeriod)
		: 'today';
	try {
		const list = await listDiscover(env, new Db(env.DB), locals.me, { period, cursor: null });
		return { period, list, signedIn: !!locals.me, failed: false };
	} catch (e) {
		console.error('discover failed', e);
		return { period, list: null, signedIn: !!locals.me, failed: true };
	}
};
