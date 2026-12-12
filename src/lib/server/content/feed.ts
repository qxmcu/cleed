// Home feed tabs (build-spec › Home feed): Following, Latest, Top, Discussions.
// Every query walks an index with a keyset cursor, 25 per page (never OFFSET).
// Shared pages (Latest, Top, Discussions) are cached for 30 s with the Workers Cache API;
// the viewer's own votes, bookmarks, hidden posts and mutes are added after the cache.
import type { Db } from '../db.ts';
import type { SessionUser } from '../auth/session.ts';
import { canSeeMature, masksSwears } from '../permissions.ts';
import { FLAIRS, type Flair } from '../../shared/catalog.ts';
import type { PostCardData } from '../../shared/view-types.ts';
import { POST_COLUMNS, toCard, type AuthorRow, type BuildBits, type PostRow } from './view.ts';
import { b64url } from '../keys.ts';

export const PAGE_SIZE = 25;
export const FEED_TABS = ['following', 'latest', 'top', 'discussions'] as const;
export type FeedTab = (typeof FEED_TABS)[number];
export const TOP_WINDOWS = ['today', 'week', 'month', 'all'] as const;
export type TopWindow = (typeof TOP_WINDOWS)[number];
const WINDOW_MS: Record<TopWindow, number | null> = {
	today: 86_400_000,
	week: 7 * 86_400_000,
	month: 30 * 86_400_000,
	all: null
};
const DISCUSSION_WINDOW_MS = 48 * 3_600_000;
const CACHE_TTL_S = 30;
/** Up to this many followed members, Following merges per-author index ranges. */
export const FOLLOWING_MERGE_MAX = 20;

export type FeedQuery = {
	tab: FeedTab;
	flairs: Flair[];
	window: TopWindow;
	cursor: string | null;
	hideMature: boolean;
};
type Cursor = { k: number; id: string };

export function encodeCursor(c: Cursor): string {
	return b64url.encode(new TextEncoder().encode(`${c.k}|${c.id}`));
}
export function decodeCursor(s: string | null): Cursor | null {
	if (!s || s.length > 100) return null;
	try {
		const [k, id] = new TextDecoder().decode(b64url.decode(s)).split('|');
		const n = Number(k);
		if (!Number.isFinite(n) || !id || !/^[0-9A-Z]{26}$/.test(id)) return null;
		return { k: n, id };
	} catch {
		return null;
	}
}

export function parseFeedQuery(url: URL, me: SessionUser | null): FeedQuery {
	const t = url.searchParams.get('tab');
	const tab: FeedTab = (FEED_TABS as readonly string[]).includes(t ?? '')
		? (t as FeedTab)
		: 'latest';
	const flairs = (url.searchParams.get('flair') ?? '')
		.split(',')
		.filter((f): f is Flair => FLAIRS.some((x) => x.id === f))
		.slice(0, FLAIRS.length);
	const w = url.searchParams.get('window');
	const window: TopWindow = (TOP_WINDOWS as readonly string[]).includes(w ?? '')
		? (w as TopWindow)
		: 'week';
	return {
		tab: tab === 'following' && !me ? 'latest' : tab,
		flairs: [...new Set(flairs)],
		window,
		cursor: url.searchParams.get('cursor'),
		hideMature: !canSeeMature(me) || url.searchParams.get('mature') === 'hide'
	};
}

export type FeedPage = { items: PostCardData[]; nextCursor: string | null; rowsRead: number };
type SharedPage = {
	posts: PostRow[];
	authors: AuthorRow[];
	builds: BuildBits[];
	nextCursor: string | null;
};

const MAIN = `p.status = 'live' AND p.listed = 1 AND (p.community_id IS NULL OR p.also_main = 1)`;

async function sharedPage(
	db: Db,
	q: FeedQuery,
	followerId: string | null,
	now: number
): Promise<SharedPage> {
	const c = decodeCursor(q.cursor);
	const mature = q.hideMature ? ' AND p.is_mature = 0' : '';
	const limit = PAGE_SIZE + 1;
	let rows: PostRow[];

	if (q.tab === 'top') {
		const since = WINDOW_MS[q.window] === null ? 0 : now - WINDOW_MS[q.window]!;
		const flair = q.flairs.length ? ` AND p.flair IN (${q.flairs.map(() => '?').join(',')})` : '';
		rows = await db.all<PostRow>(
			`SELECT ${POST_COLUMNS} FROM posts p INDEXED BY posts_status_hot
			  WHERE ${MAIN} AND p.hot_score > 0 AND p.created_at >= ?${mature}${flair}
			    ${c ? 'AND (p.hot_score < ? OR (p.hot_score = ? AND p.id < ?))' : ''}
			  ORDER BY p.hot_score DESC, p.id DESC LIMIT ?`,
			since,
			...q.flairs,
			...(c ? [c.k, c.k, c.id] : []),
			limit
		);
		return finish(db, rows, (p) => ({ k: p.hot_score, id: p.id }));
	}

	if (q.tab === 'discussions') {
		rows = await db.all<PostRow>(
			`SELECT ${POST_COLUMNS} FROM posts p INDEXED BY posts_type_status_activity
			  WHERE p.type = 'discussion' AND ${MAIN} AND p.last_activity_at >= ?${mature}
			    ${q.flairs.length ? `AND p.flair IN (${q.flairs.map(() => '?').join(',')})` : ''}
			    ${c ? 'AND (p.last_activity_at < ? OR (p.last_activity_at = ? AND p.id < ?))' : ''}
			  ORDER BY p.last_activity_at DESC, p.id DESC LIMIT ?`,
			now - DISCUSSION_WINDOW_MS,
			...q.flairs,
			...(c ? [c.k, c.k, c.id] : []),
			limit
		);
		return finish(db, rows, (p) => ({ k: p.last_activity_at, id: p.id }));
	}

	const keyset = c ? 'AND (p.created_at < ? OR (p.created_at = ? AND p.id < ?))' : '';
	const keyArgs = c ? [c.k, c.k, c.id] : [];

	if (q.tab === 'following') {
		const follows = await db.all<{ followee_id: string }>(
			"SELECT followee_id FROM follows WHERE follower_id = ? AND followee_type = 'user' LIMIT ?",
			followerId,
			FOLLOWING_MERGE_MAX + 1
		);
		if (!follows.length) return { posts: [], authors: [], builds: [], nextCursor: null };
		const flair = q.flairs.length
			? ` AND p.flair IN (${q.flairs.map((f) => `'${f}'`).join(',')})`
			: '';
		if (follows.length <= FOLLOWING_MERGE_MAX) {
			// One bounded index range per followed member (at most 26 rows each), merged.
			// IDs are ULIDs from D1 and flairs come from a fixed list, checked before inlining,
			// which keeps the statement under D1's 100-parameter limit.
			const lit = (id: string) => {
				if (!/^[0-9A-Z]{26}$/.test(id)) throw new Error('unexpected id');
				return `'${id}'`;
			};
			const ks = c
				? `AND (p.created_at < ${Number(c.k)} OR (p.created_at = ${Number(c.k)} AND p.id < ${lit(c.id)}))`
				: '';
			const parts = follows.map(
				(f) => `SELECT * FROM (SELECT ${POST_COLUMNS} FROM posts p INDEXED BY posts_author_created
				         WHERE p.author_id = ${lit(f.followee_id)} AND ${MAIN}${mature}${flair} ${ks}
				         ORDER BY p.created_at DESC, p.id DESC LIMIT ${limit})`
			);
			rows = await db.all<PostRow>(
				`SELECT * FROM (${parts.join(' UNION ALL ')}) ORDER BY created_at DESC, id DESC LIMIT ${limit}`
			);
		} else {
			// Many follows: walk the newest-first index once and keep followed authors' posts.
			rows = await db.all<PostRow>(
				`SELECT ${POST_COLUMNS} FROM posts p INDEXED BY posts_status_created
				  WHERE ${MAIN}${mature}${flair} ${keyset}
				    AND p.author_id IN (SELECT followee_id FROM follows WHERE follower_id = ? AND followee_type = 'user')
				  ORDER BY p.created_at DESC, p.id DESC LIMIT ?`,
				...keyArgs,
				followerId,
				limit
			);
		}
		return finish(db, rows, (p) => ({ k: p.created_at, id: p.id }));
	}

	// Latest. With flair filters: one index range per flair, merged.
	if (q.flairs.length) {
		const parts = q.flairs.map(
			() => `SELECT * FROM (SELECT ${POST_COLUMNS} FROM posts p INDEXED BY posts_status_flair_created
			         WHERE p.flair = ? AND ${MAIN}${mature} ${keyset}
			         ORDER BY p.created_at DESC, p.id DESC LIMIT ${limit})`
		);
		rows = await db.all<PostRow>(
			`SELECT * FROM (${parts.join(' UNION ALL ')}) ORDER BY created_at DESC, id DESC LIMIT ?`,
			...q.flairs.flatMap((f) => [f, ...keyArgs]),
			limit
		);
	} else {
		rows = await db.all<PostRow>(
			`SELECT ${POST_COLUMNS} FROM posts p INDEXED BY posts_status_created
			  WHERE ${MAIN}${mature} ${keyset}
			  ORDER BY p.created_at DESC, p.id DESC LIMIT ?`,
			...keyArgs,
			limit
		);
	}
	return finish(db, rows, (p) => ({ k: p.created_at, id: p.id }));
}

async function finish(db: Db, rows: PostRow[], key: (p: PostRow) => Cursor): Promise<SharedPage> {
	const more = rows.length > PAGE_SIZE;
	const posts = rows.slice(0, PAGE_SIZE);
	const authorIds = [...new Set(posts.map((p) => p.author_id))];
	const buildIds = posts.filter((p) => p.type === 'build').map((p) => p.id);
	const [authors, builds] = await Promise.all([
		authorIds.length
			? db.all<AuthorRow>(
					`SELECT id, handle, display_name, status, is_builder, role FROM users WHERE id IN (${authorIds.map(() => '?').join(',')})`,
					...authorIds
				)
			: Promise.resolve([]),
		buildIds.length
			? db.all<BuildBits>(
					`SELECT post_id, name, one_liner, feedback_count FROM builds WHERE post_id IN (${buildIds.map(() => '?').join(',')})`,
					...buildIds
				)
			: Promise.resolve([])
	]);
	return {
		posts,
		authors,
		builds,
		nextCursor: more ? encodeCursor(key(posts[posts.length - 1]!)) : null
	};
}

/** The Workers Cache API, where present (not in Node test runs or `vite preview`). */
function edgeCache(): Cache | null {
	const c = (globalThis as { caches?: CacheStorage & { default?: Cache } }).caches;
	return c?.default ?? null;
}

function cacheKey(q: FeedQuery): Request {
	const u = new URL('https://feed-cache.cleed.invalid/');
	u.searchParams.set('tab', q.tab);
	u.searchParams.set('flair', q.flairs.slice().sort().join(','));
	u.searchParams.set('window', q.window);
	u.searchParams.set('cursor', q.cursor ?? '');
	u.searchParams.set('mature', q.hideMature ? 'hide' : 'show');
	return new Request(u);
}

export async function loadFeed(
	env: Env,
	db: Db,
	me: SessionUser | null,
	q: FeedQuery,
	waitUntil?: (p: Promise<unknown>) => void,
	now = Date.now()
): Promise<FeedPage> {
	let shared: SharedPage | null = null;
	const cache = q.tab !== 'following' ? edgeCache() : null;
	const key = cache ? cacheKey(q) : null;
	if (cache && key) {
		const hit = await cache.match(key);
		if (hit) shared = (await hit.json()) as SharedPage;
	}
	if (!shared) {
		shared = await sharedPage(db, q, me?.id ?? null, now);
		if (cache && key) {
			const put = cache.put(
				key,
				new Response(JSON.stringify(shared), {
					headers: { 'content-type': 'application/json', 'cache-control': `max-age=${CACHE_TTL_S}` }
				})
			);
			if (waitUntil) waitUntil(put);
			else await put;
		}
	}
	return { ...(await personalise(env, db, me, shared)), rowsRead: db.rowsRead };
}

async function personalise(env: Env, db: Db, me: SessionUser | null, page: SharedPage) {
	const ids = page.posts.map((p) => p.id);
	const authorIds = [...new Set(page.posts.map((p) => p.author_id))];
	const votes = new Map<string, 1 | -1>();
	const bookmarks = new Set<string>();
	let hidden = new Set<string>();
	let muted = new Set<string>();
	if (me && ids.length) {
		const ph = ids.map(() => '?').join(',');
		const ah = authorIds.map(() => '?').join(',');
		const [v, b, h, m] = await Promise.all([
			db.all<{ target_id: string; value: 1 | -1 }>(
				`SELECT target_id, value FROM votes WHERE user_id = ? AND target_type = 'post' AND target_id IN (${ph})`,
				me.id,
				...ids
			),
			db.all<{ target: string }>(
				`SELECT target FROM bookmarks WHERE user_id = ? AND target IN (${ph})`,
				me.id,
				...ids.map((i) => `post:${i}`)
			),
			db.all<{ post_id: string }>(
				`SELECT post_id FROM hidden_posts WHERE user_id = ? AND post_id IN (${ph})`,
				me.id,
				...ids
			),
			db.all<{ id: string }>(
				`SELECT muted_id AS id FROM mutes WHERE user_id = ? AND kind = 'mute' AND muted_id IN (${ah})
				 UNION SELECT blocked_id FROM blocks WHERE user_id = ? AND blocked_id IN (${ah})`,
				me.id,
				...authorIds,
				me.id,
				...authorIds
			)
		]);
		for (const r of v) votes.set(r.target_id, r.value);
		for (const r of b) bookmarks.add(r.target.slice(5));
		hidden = new Set(h.map((r) => r.post_id));
		muted = new Set(m.map((r) => r.id));
	}
	const authors = new Map(page.authors.map((a) => [a.id, a]));
	const builds = new Map(page.builds.map((b) => [b.post_id, b]));
	const viewer = { id: me?.id ?? null, mask: masksSwears(me), votes, bookmarks };
	void env;
	return {
		items: page.posts
			.filter((p) => !hidden.has(p.id) && !muted.has(p.author_id))
			.map((p) => toCard(p, authors.get(p.author_id), viewer, builds.get(p.id))),
		nextCursor: page.nextCursor
	};
}

/** For the "3 new posts" pill: how many posts arrived since the page was loaded (max 26). */
export async function countNewer(
	db: Db,
	me: SessionUser | null,
	q: FeedQuery,
	since: number
): Promise<number> {
	if (q.tab !== 'latest' && q.tab !== 'following') return 0;
	if (q.tab === 'following') {
		if (!me) return 0;
		const r = await db.first<{ c: number }>(
			`SELECT count(*) AS c FROM (SELECT 1 FROM follows f JOIN posts p INDEXED BY posts_author_created ON p.author_id = f.followee_id
			  WHERE f.follower_id = ? AND f.followee_type = 'user' AND p.created_at > ? AND ${MAIN} LIMIT ${PAGE_SIZE + 1})`,
			me.id,
			since
		);
		return r?.c ?? 0;
	}
	const r = await db.first<{ c: number }>(
		`SELECT count(*) AS c FROM (SELECT 1 FROM posts p INDEXED BY posts_status_created WHERE ${MAIN} AND p.created_at > ?
		  ${q.hideMature ? 'AND p.is_mature = 0' : ''} LIMIT ${PAGE_SIZE + 1})`,
		since
	);
	return r?.c ?? 0;
}
