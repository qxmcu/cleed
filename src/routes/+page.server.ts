// Home: the feed for signed-in members, the landing page for visitors (build-spec › Screens).
import { env, waitUntil } from 'cloudflare:workers';
import { Db } from '#lib/server/db.ts';
import { loadFeed, parseFeedQuery } from '#lib/server/content/feed.ts';
import { canSeeMature, DOWNVOTE_KARMA } from '#lib/server/permissions.ts';
import { suggestions } from '#lib/server/onboarding.ts';
import type { PostCardData } from '#lib/shared/view-types.ts';
import { landingShipFriday, landingShowcase } from '#lib/server/content/landing.ts';
import type { PageServerLoad } from './$types';

/** Following becomes the default tab once a member follows this many people. */
const FOLLOWING_DEFAULT_AT = 5;

export const load: PageServerLoad = async ({ locals, url }) => {
	const me = locals.me;
	const db = new Db(env.DB);

	if (!me) {
		// Only real content: each block is null when there isn't enough of it, and the landing
		// then shows its illustration or hides the section.
		const [shipFriday, showcase] = await Promise.all([
			landingShipFriday(db).catch((e) => {
				console.error('landing ship friday failed', e);
				return null;
			}),
			landingShowcase(db).catch((e) => {
				console.error('landing showcase failed', e);
				return null;
			})
		]);
		return { view: 'landing' as const, shipFriday, showcase };
	}

	const follows = await db.first<{ c: number }>(
		`SELECT count(*) AS c FROM (SELECT 1 FROM follows WHERE follower_id = ? AND followee_type = 'user' LIMIT ${FOLLOWING_DEFAULT_AT})`,
		me.id
	);
	const followCount = follows?.c ?? 0;
	const feedUrl = new URL(url);
	if (!feedUrl.searchParams.has('tab'))
		feedUrl.searchParams.set('tab', followCount >= FOLLOWING_DEFAULT_AT ? 'following' : 'latest');
	const q = parseFeedQuery(feedUrl, me);
	const loadedAt = Date.now();

	let items: PostCardData[] = [];
	let nextCursor: string | null = null;
	let feedError = false;
	try {
		const page = await loadFeed(env, db, me, { ...q, cursor: null }, waitUntil);
		items = page.items;
		nextCursor = page.nextCursor;
		if (env.APP_ENV === 'development') {
			const flag = page.rowsRead > 1000 ? ' OVER BUDGET' : '';
			console.log(`[rows_read] home tab=${q.tab} ${page.rowsRead}${flag}`);
		}
	} catch (e) {
		console.error('home feed failed', e);
		feedError = true;
	}

	// Following with nobody followed yet: suggest people and communities instead.
	const suggest =
		q.tab === 'following' && followCount === 0 && !feedError ? await suggestions(db, me) : null;

	return {
		view: 'feed' as const,
		tab: q.tab,
		window: q.window,
		flairs: q.flairs,
		hideMature: url.searchParams.get('mature') === 'hide',
		canSeeMature: canSeeMature(me),
		canDownvote: me.karma >= DOWNVOTE_KARMA || me.role === 'admin',
		items,
		nextCursor,
		feedError,
		loadedAt,
		suggest
	};
};
