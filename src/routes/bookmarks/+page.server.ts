// /bookmarks (build-spec › Routes): the member's saved posts and news, newest save first.
import { env } from 'cloudflare:workers';
import { redirect } from '@sveltejs/kit';
import { Db } from '#lib/server/db.ts';
import { BOOKMARK_TABS, loadBookmarks, type BookmarkTab } from '#lib/server/content/bookmarks.ts';
import { canSeeMature, DOWNVOTE_KARMA } from '#lib/server/permissions.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	const me = locals.me;
	if (!me) redirect(303, '/signin?next=' + encodeURIComponent(url.pathname + url.search));
	const t = url.searchParams.get('tab');
	const tab: BookmarkTab = (BOOKMARK_TABS as readonly string[]).includes(t ?? '')
		? (t as BookmarkTab)
		: 'posts';
	try {
		const page = await loadBookmarks(env, new Db(env.DB), me, tab, null);
		return {
			tab,
			...page,
			failed: false,
			canSeeMature: canSeeMature(me),
			canDownvote: me.karma >= DOWNVOTE_KARMA || me.role === 'admin'
		};
	} catch (err) {
		console.error(JSON.stringify({ level: 'error', where: 'bookmarks', message: String(err) }));
		return {
			tab,
			posts: [],
			news: [],
			nextCursor: null,
			failed: true,
			canSeeMature: false,
			canDownvote: false
		};
	}
};
