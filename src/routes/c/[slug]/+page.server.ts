// /c/:slug: a community's page (build-spec › Community page). Public.
import { env } from 'cloudflare:workers';
import { error } from '@sveltejs/kit';
import { Db } from '#lib/server/db.ts';
import { communityPage } from '#lib/server/content/communities.ts';
import { communityGroups } from '#lib/server/dm/groups.ts';
import { loadCommunityFeed } from '#lib/server/content/feed.ts';
import { canSeeMature, DOWNVOTE_KARMA } from '#lib/server/permissions.ts';
import { COMMUNITY_POST_SORTS, type CommunityPostSort } from '#lib/shared/communities.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, url, setHeaders }) => {
	setHeaders({ 'cache-control': 'private, no-store' });
	const db = new Db(env.DB, env.APP_ENV === 'development');
	const page = await communityPage(db, locals.me, params.slug);
	if (!page) error(404, { code: 'not_found', message: 'No community lives here.' });
	const asked = url.searchParams.get('sort') ?? 'hot';
	const sort: CommunityPostSort = (COMMUNITY_POST_SORTS as readonly string[]).includes(asked)
		? (asked as CommunityPostSort)
		: 'hot';
	const tab = url.searchParams.get('tab') === 'about' ? 'about' : 'posts';
	let feed = null;
	let failed = false;
	if (tab === 'posts') {
		try {
			feed = await loadCommunityFeed(env, db, locals.me, page.community.id, sort, null);
		} catch (e) {
			console.error(
				JSON.stringify({ level: 'error', event: 'community_feed_failed', message: String(e) })
			);
			failed = true;
		}
	}
	const me = locals.me;
	const groups = await communityGroups(db, me, page.community.id).catch(() => []);
	return {
		...page,
		groups,
		sort,
		tab,
		feed,
		failed,
		signedIn: !!me,
		adult: me?.ageBand === '18+',
		canSeeMature: canSeeMature(me),
		canDownvote: !!me && (me.karma >= DOWNVOTE_KARMA || me.role === 'admin'),
		origin: url.origin
	};
};
