// Shared load for /p/:id/:slug and /b/:id/:slug (build-spec › Post page). Redirects to the
// canonical URL (right prefix and slug), 404s for missing and held-for-others posts.
import { env } from 'cloudflare:workers';
import { error, redirect } from '@sveltejs/kit';
import { Db } from './db.ts';
import { loadPostPage } from './content/post-page.ts';
import { COMMENT_SORTS, type CommentSort } from './content/comments.ts';
import type { SessionUser } from './auth/session.ts';

export async function loadPostRoute(id: string, url: URL, me: SessionUser | null) {
	const db = new Db(env.DB);
	const s = url.searchParams.get('sort');
	const sort: CommentSort = (COMMENT_SORTS as readonly string[]).includes(s ?? '')
		? (s as CommentSort)
		: 'best';
	const thread = url.searchParams.get('thread');
	const page = await loadPostPage(env, db, me, id, {
		sort,
		root: thread && /^[0-9A-Z]{26}$/.test(thread) ? thread : null
	});
	if (!page) error(404, { code: 'not_found', message: 'This page wandered off.' });
	if (url.pathname !== page.post.url) redirect(301, page.post.url + url.search);
	// After publishing a build, its builder is asked once whether to list it on Discover builds.
	const offerListing =
		url.searchParams.get('published') === '1' &&
		page.post.isOwn &&
		page.post.type === 'build' &&
		page.post.status === 'live' &&
		!(await db.first('SELECT 1 FROM discover_listings WHERE post_id = ?', page.post.id));
	if (env.APP_ENV === 'development') console.log(`[rows_read] post ${db.rowsRead}`);
	return {
		offerListing,
		...page,
		sort,
		thread: thread ?? null,
		signedIn: !!me,
		// Flow 10: the first post's page offers push, once per member.
		offerPush: url.searchParams.get('welcome') === '1' && !!me && me.prefs.pushPrompted !== true
	};
}
