// Home feed tabs (build-spec › Home feed): Following, Latest, Top, Discussions.
// Every query walks an index with a keyset cursor, 25 per page (never OFFSET).
// Shared pages (Latest, Top, Discussions) are cached for 30 s with the Workers Cache API;
// the viewer's own votes, bookmarks, hidden posts and mutes are added after the cache.
import { flairsById } from './community-flairs.ts';
import { blockedCommunityIds, hasMutedWord, mutedWords } from './privacy.ts';
import type { Db } from '../db.ts';
import { moderationWordLists } from '../moderation/review.ts';
import type { SessionUser } from '../auth/session.ts';
import { canSeeMature, masksSwears } from '../permissions.ts';
import { FLAIRS, type Flair } from '../../shared/catalog.ts';
import type { PostCardData } from '../../shared/view-types.ts';
import type { CommunityPostSort } from '../../shared/communities.ts';
import {
	POST_COLUMNS,
	toCard,
	toQuote,
	type AuthorRow,
	type BuildBits,
	type NewsBits,
	type PostRow
} from './view.ts';
import { newsPath } from '../news/feed.ts';
import { b64url } from '../keys.ts';
import { avatarUrl } from '../media/serve.ts';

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
/** Following merges up to this many followed members' timelines (one D1 batch per round). */
export const FOLLOWING_MAX = 100;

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
		// The tie-breaker is a ULID, or a row's seq where the index already orders by it.
		if (!Number.isFinite(n) || !id || !/^(?:[0-9A-Z]{26}|\d{1,15})$/.test(id)) return null;
		return { k: n, id };
	} catch {
		return null;
	}
}

export function parseFeedQuery(url: URL, me: SessionUser | null): FeedQuery {
	const t = url.searchParams.get('tab');
	const saved = me?.prefs.defaultTab;
	const tab: FeedTab = (FEED_TABS as readonly string[]).includes(t ?? '')
		? (t as FeedTab)
		: saved && (FEED_TABS as readonly string[]).includes(saved)
			? (saved as FeedTab)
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
	/** Posts that quote posts and reposts point at, and news items reposted. */
	quoted?: PostRow[];
	news?: NewsBits[];
	nextCursor: string | null;
};

const MAIN = `p.status = 'live' AND p.listed = 1 AND (p.community_id IS NULL OR p.also_main = 1)`;
// Following also carries plain reposts by the people the member follows.
const MAIN_FOLLOWING = `p.status = 'live' AND (p.listed = 1 OR p.repost = 1) AND (p.community_id IS NULL OR p.also_main = 1)`;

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

	// Every ordering ends with p.seq (the rowid), which each index already holds, so SQLite
	// reads exactly the rows it returns instead of sorting a wider range.
	// Row-value comparison so SQLite seeks straight to the cursor inside the index range.
	const seqKey = (col: string) => (c ? `AND (${col}, p.seq) < (?, ?)` : '');
	const seqArgs = c ? [c.k, Number(c.id)] : [];
	if (c && !/^\d+$/.test(c.id)) return { posts: [], authors: [], builds: [], nextCursor: null };
	const flairIn = q.flairs.length ? ` AND p.flair IN (${q.flairs.map(() => '?').join(',')})` : '';

	if (q.tab === 'top') {
		const since = WINDOW_MS[q.window] === null ? 0 : now - WINDOW_MS[q.window]!;
		rows = await db.all<PostRow>(
			`SELECT ${POST_COLUMNS} FROM posts p INDEXED BY posts_status_hot
			  WHERE ${MAIN} AND p.hot_score > 0 AND p.created_at >= ?${mature}${flairIn} ${seqKey('p.hot_score')}
			  ORDER BY p.hot_score DESC, p.seq DESC LIMIT ?`,
			since,
			...q.flairs,
			...seqArgs,
			limit
		);
		return finish(db, rows, (p) => ({ k: p.hot_score, id: String(p.seq) }));
	}

	if (q.tab === 'discussions') {
		rows = await db.all<PostRow>(
			`SELECT ${POST_COLUMNS} FROM posts p INDEXED BY posts_type_status_activity
			  WHERE p.type = 'discussion' AND ${MAIN} AND p.last_activity_at >= ?${mature}${flairIn} ${seqKey('p.last_activity_at')}
			  ORDER BY p.last_activity_at DESC, p.seq DESC LIMIT ?`,
			now - DISCUSSION_WINDOW_MS,
			...q.flairs,
			...seqArgs,
			limit
		);
		return finish(db, rows, (p) => ({ k: p.last_activity_at, id: String(p.seq) }));
	}

	if (q.tab === 'following') {
		rows = await followingRows(
			db,
			q,
			followerId!,
			c ? { k: c.k, seq: Number(c.id) } : null,
			mature,
			flairIn
		);
		return finish(db, rows, (p) => ({ k: p.created_at, id: String(p.seq) }));
	}

	// Latest with flair filters: a bounded merge of one index range per flair.
	if (q.flairs.length > 1) {
		rows = await mergeRanges(
			db,
			q.flairs.map((f) => ({
				sql: `SELECT ${POST_COLUMNS} FROM posts p INDEXED BY posts_status_flair_created
				       WHERE p.flair = ? AND ${MAIN}${mature} ${seqKey('p.created_at')}`,
				params: [f, ...seqArgs]
			}))
		);
		return finish(db, rows, (p) => ({ k: p.created_at, id: String(p.seq) }));
	}
	rows = await db.all<PostRow>(
		`SELECT ${POST_COLUMNS} FROM posts p INDEXED BY ${q.flairs.length ? 'posts_status_flair_created' : 'posts_status_created'}
		  WHERE ${MAIN}${mature}${flairIn} ${seqKey('p.created_at')}
		  ORDER BY p.created_at DESC, p.seq DESC LIMIT ?`,
		...q.flairs,
		...seqArgs,
		limit
	);
	return finish(db, rows, (p) => ({ k: p.created_at, id: String(p.seq) }));
}

/** Following, newest first: a bounded merge of each followed member's index range. */
async function followingRows(
	db: Db,
	q: FeedQuery,
	followerId: string,
	c: { k: number; seq: number } | null,
	mature: string,
	flairIn: string
): Promise<PostRow[]> {
	const follows = await db.all<{ followee_id: string }>(
		"SELECT followee_id FROM follows WHERE follower_id = ? AND followee_type = 'user' LIMIT ?",
		followerId,
		FOLLOWING_MAX
	);
	return mergeRanges(
		db,
		follows.map((f) => ({
			sql: `SELECT ${POST_COLUMNS} FROM posts p INDEXED BY posts_author_created
			       WHERE p.author_id = ? AND ${MAIN_FOLLOWING}${mature}${flairIn} ${c ? 'AND (p.created_at, p.seq) < (?, ?)' : ''}`,
			params: [f.followee_id, ...q.flairs, ...(c ? [c.k, c.seq] : [])]
		}))
	);
}

/**
 * Newest-first merge of several index ranges (one per followed member or per flair), each a
 * query ending in its WHERE clause. Round 1 reads a small slice of every range (about
 * PAGE_SIZE / k rows); round 2 tops up only the ranges whose slice ran out above the page's
 * cut-off. Reads stay near PAGE_SIZE + 2k rows however long each range is, and each round is
 * one D1 batch.
 */
async function mergeRanges(
	db: Db,
	ranges: { sql: string; params: unknown[] }[]
): Promise<PostRow[]> {
	const limit = PAGE_SIZE + 1;
	if (!ranges.length) return [];
	const order = 'ORDER BY p.created_at DESC, p.seq DESC LIMIT ?';
	const slice = Math.max(2, Math.ceil(limit / ranges.length) + 1);
	const first = await db.batchAll<PostRow>(
		ranges.map((r) => ({ sql: `${r.sql} ${order}`, params: [...r.params, slice] }))
	);
	const newestFirst = (a: PostRow, b: PostRow) => b.created_at - a.created_at || b.seq - a.seq;
	let merged = first.flat().sort(newestFirst).slice(0, limit);
	const cut = merged.length === limit ? merged[limit - 1]! : null;
	// A range whose slice was full and still above the cut-off may hold more rows for this page.
	const topUp = first
		.map((list, i) => ({ list, range: ranges[i]! }))
		.filter(
			({ list }) => list.length === slice && (!cut || newestFirst(list[list.length - 1]!, cut) < 0)
		);
	if (topUp.length) {
		const more = await db.batchAll<PostRow>(
			topUp.map(({ list, range }) => {
				const last = list[list.length - 1]!;
				return {
					sql: `${range.sql} AND (p.created_at, p.seq) < (?, ?) ${cut ? 'AND (p.created_at, p.seq) >= (?, ?)' : ''} ${order}`,
					params: [
						...range.params,
						last.created_at,
						last.seq,
						...(cut ? [cut.created_at, cut.seq] : []),
						limit
					]
				};
			})
		);
		merged = [...merged, ...more.flat()].sort(newestFirst).slice(0, limit);
	}
	return merged;
}

async function finish(db: Db, rows: PostRow[], key: (p: PostRow) => Cursor): Promise<SharedPage> {
	const more = rows.length > PAGE_SIZE;
	const posts = rows.slice(0, PAGE_SIZE);
	const quotedIds = [...new Set(posts.map((p) => p.quote_of).filter((v): v is string => !!v))];
	const newsIds = [
		...new Set(posts.filter((p) => p.repost && p.news_item_id).map((p) => p.news_item_id as string))
	];
	const [quoted, news] = await Promise.all([
		quotedIds.length
			? db.all<PostRow>(
					`SELECT ${POST_COLUMNS} FROM posts p WHERE p.id IN (${quotedIds.map(() => '?').join(',')})`,
					...quotedIds
				)
			: Promise.resolve([] as PostRow[]),
		newsIds.length
			? db.all<NewsBits>(
					`SELECT n.id, n.slug, n.title, n.ai_brief, s.name AS source FROM news_items n
					   JOIN news_sources s ON s.id = n.source_id WHERE n.id IN (${newsIds.map(() => '?').join(',')})`,
					...newsIds
				)
			: Promise.resolve([] as NewsBits[])
	]);
	const all = [...posts, ...quoted];
	const authorIds = [...new Set(all.map((p) => p.author_id))];
	const buildIds = [...new Set(all.filter((p) => p.type === 'build').map((p) => p.id))];
	// One single-key lookup per author in one batch: 1 row read each, where IN (...) costs 2.
	const [authorLists, builds] = await Promise.all([
		db.batchAll<AuthorRow>(
			authorIds.map((id) => ({
				sql: 'SELECT id, handle, display_name, status, is_builder, role, age_band, avatar_key FROM users WHERE id = ?',
				params: [id]
			}))
		),
		buildIds.length
			? db.all<BuildBits>(
					`SELECT post_id, name, one_liner, feedback_count FROM builds WHERE post_id IN (${buildIds.map(() => '?').join(',')})`,
					...buildIds
				)
			: Promise.resolve([])
	]);
	return {
		posts,
		authors: authorLists.flat(),
		builds,
		quoted,
		news,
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
		if (hit) {
			shared = (await hit.json()) as SharedPage;
			if (shared.posts.length) {
				const live = await db.all<{ id: string; moderation_version: number }>(
					`SELECT id, moderation_version FROM posts WHERE id IN (${shared.posts.map(() => '?').join(',')})
					 AND status = 'live'`,
					...shared.posts.map(({ id }) => id)
				);
				const versions = new Map(live.map((p) => [p.id, p.moderation_version]));
				// A live post that was edited since the page was cached would drop out for up to 30 s;
				// rebuild the page instead (L4). Posts no longer live just leave the list.
				if (
					shared.posts.some(
						(p) => versions.has(p.id) && versions.get(p.id) !== p.moderation_version
					)
				)
					shared = null;
				else shared.posts = shared.posts.filter((p) => versions.has(p.id));
			}
		}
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
	const quoted = new Map((page.quoted ?? []).map((q) => [q.id, q]));
	const newsById = new Map((page.news ?? []).map((n) => [n.id, n]));
	// A plain repost shows the original post, so the viewer's votes and bookmarks are its own.
	const shownId = (p: PostRow) => (p.repost && p.quote_of ? p.quote_of : p.id);
	const ids = [...new Set(page.posts.map(shownId))];
	const authorIds = [
		...new Set([
			...page.posts.map((p) => p.author_id),
			...[...quoted.values()].map((q) => q.author_id)
		])
	];
	const votes = new Map<string, 1 | -1>();
	const bookmarks = new Set<string>();
	let hidden = new Set<string>();
	let muted = new Set<string>();
	let reposted = new Set<string>();
	let blockedCommunities = new Set<string>();
	let words: string[] = [];
	if (me && ids.length) {
		const ph = ids.map(() => '?').join(',');
		const ah = authorIds.map(() => '?').join(',');
		const [v, b, h, m, r, w, cb] = await Promise.all([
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
				 UNION SELECT blocked_id FROM blocks WHERE user_id = ? AND blocked_id IN (${ah})
				 UNION SELECT user_id FROM blocks WHERE blocked_id = ? AND user_id IN (${ah})`,
				me.id,
				...authorIds,
				me.id,
				...authorIds,
				me.id,
				...authorIds
			),
			// The viewer's own live reposts of these posts, so the menu offers "Undo repost".
			db.all<{ quote_of: string }>(
				`SELECT quote_of FROM posts INDEXED BY posts_one_repost
				  WHERE author_id = ? AND repost = 1 AND status = 'live' AND quote_of IS NOT NULL AND quote_of IN (${ph})`,
				me.id,
				...ids
			),
			mutedWords(db, me.id),
			blockedCommunityIds(db, me.id)
		]);
		words = w;
		blockedCommunities = cb;
		reposted = new Set(r.map((x) => x.quote_of));
		for (const r of v) votes.set(r.target_id, r.value);
		for (const r of b) bookmarks.add(r.target.slice(5));
		hidden = new Set(h.map((r) => r.post_id));
		muted = new Set(m.map((r) => r.id));
	}
	// Reposted and quoted originals from a private community show only to people who can open
	// it; everyone else gets the "not available" stub, or no card for a plain repost (M18).
	const closed = await hiddenCommunities(db, me, [
		...new Set([...quoted.values()].map((q) => q.community_id).filter((c): c is string => !!c))
	]);
	const authors = new Map(page.authors.map((a) => [a.id, a]));
	const builds = new Map(page.builds.map((b) => [b.post_id, b]));
	const mask = masksSwears(me);
	const lists = page.posts.length
		? await moderationWordLists(env).catch(() => ({ masked: [], always: [] }))
		: null;
	const extra = lists && mask ? new Set(lists.masked) : undefined;
	const always = lists ? new Set(lists.always) : undefined;
	const communityFlairs = await flairsById(db, [
		...page.posts.map((p) => p.community_flair_id),
		...[...quoted.values()].map((q) => q.community_flair_id)
	]);
	const viewer = {
		id: me?.id ?? null,
		mask,
		extra,
		always,
		votes,
		bookmarks,
		communityFlairs,
		avatarOf: (key: string | null | undefined) => avatarUrl(env, key)
	};
	const seeMature = !!me && canSeeMature(me);
	const reposter = (p: PostRow) => {
		const a = authors.get(p.author_id);
		return a ? { id: a.id, handle: a.handle, name: a.display_name } : null;
	};
	const items: PostCardData[] = [];
	const seen = new Set<string>();
	for (const p of page.posts) {
		if (hidden.has(shownId(p)) || muted.has(p.author_id)) continue;
		// Communities the member blocked (Settings › Privacy) stay out of every feed.
		if (p.community_id && blockedCommunities.has(p.community_id)) continue;
		let card: PostCardData;
		if (p.repost && p.quote_of) {
			const o = quoted.get(p.quote_of);
			if (!o || o.status !== 'live' || muted.has(o.author_id)) continue;
			if (o.community_id && blockedCommunities.has(o.community_id)) continue;
			if (o.community_id && closed.has(o.community_id)) continue;
			if (o.is_mature && !seeMature) continue;
			card = {
				...toCard(o, authors.get(o.author_id), viewer, builds.get(o.id)),
				repostedBy: reposter(p)
			};
		} else if (p.repost && p.news_item_id) {
			const n = newsById.get(p.news_item_id);
			if (!n) continue;
			card = {
				...toCard(p, authors.get(p.author_id), viewer),
				id: p.id,
				url: newsPath(n),
				kind: 'news_share',
				flair: 'news',
				title: n.title,
				excerpt: n.ai_brief ?? '',
				news: { source: n.source, brief: n.ai_brief },
				repostedBy: reposter(p)
			};
		} else {
			card = toCard(p, authors.get(p.author_id), viewer, builds.get(p.id));
			if (p.quote_of) {
				const o = quoted.get(p.quote_of);
				const hide =
					!o ||
					muted.has(o.author_id) ||
					(o.is_mature === 1 && !seeMature) ||
					(!!o.community_id && closed.has(o.community_id));
				card.quote = toQuote(
					hide ? undefined : o,
					o ? authors.get(o.author_id) : undefined,
					viewer,
					o ? builds.get(o.id) : undefined
				);
			}
		}
		if (me) card.reposted = reposted.has(card.id);
		// Muted words (Settings › Privacy) hide the card for this member.
		if (words.length && hasMutedWord(`${card.title ?? ''} ${card.excerpt ?? ''}`, words)) continue;
		// The same post reposted by two people (or posted and reposted) shows once.
		if (seen.has(card.id)) continue;
		seen.add(card.id);
		items.push(card);
	}
	return { items, nextCursor: page.nextCursor };
}

/** Of these communities, the private ones the viewer can't open (admins open all). */
async function hiddenCommunities(
	db: Db,
	me: SessionUser | null,
	ids: string[],
	now = Date.now()
): Promise<Set<string>> {
	if (!ids.length || me?.role === 'admin') return new Set();
	const viewer = me?.id ?? '';
	const rows = await db.all<{ id: string }>(
		`SELECT c.id FROM communities c
		  WHERE c.id IN (${ids.map(() => '?').join(',')}) AND c.visibility = 'private'
		    AND NOT EXISTS (SELECT 1 FROM community_mods m WHERE m.community_id = c.id AND m.user_id = ?)
		    AND NOT EXISTS (SELECT 1 FROM community_members mb WHERE mb.community_id = c.id AND mb.user_id = ?
		          AND NOT EXISTS (SELECT 1 FROM community_bans b WHERE b.community_id = c.id AND b.user_id = ?
		                            AND (b.expires_at IS NULL OR b.expires_at > ?)))`,
		...ids,
		viewer,
		viewer,
		viewer,
		now
	);
	return new Set(rows.map((r) => r.id));
}

/** For the "3 new posts" pill: how many posts arrived since the page was loaded (max 26). */
export async function countNewer(
	db: Db,
	me: SessionUser | null,
	q: FeedQuery,
	since: number
): Promise<number> {
	if (q.tab !== 'latest' && q.tab !== 'following') return 0;
	// The same flair and Mature filters as the feed itself (L1).
	const flairIn = q.flairs.length ? ` AND p.flair IN (${q.flairs.map(() => '?').join(',')})` : '';
	const mature = q.hideMature ? ' AND p.is_mature = 0' : '';
	if (q.tab === 'following') {
		if (!me) return 0;
		const r = await db.first<{ c: number }>(
			`SELECT count(*) AS c FROM (SELECT 1 FROM follows f JOIN posts p INDEXED BY posts_author_created ON p.author_id = f.followee_id
			  WHERE f.follower_id = ? AND f.followee_type = 'user' AND p.created_at > ? AND ${MAIN_FOLLOWING}${flairIn}${mature}
			  LIMIT ${PAGE_SIZE + 1})`,
			me.id,
			since,
			...q.flairs
		);
		return r?.c ?? 0;
	}
	const r = await db.first<{ c: number }>(
		`SELECT count(*) AS c FROM (SELECT 1 FROM posts p INDEXED BY posts_status_created WHERE ${MAIN} AND p.created_at > ?
		  ${flairIn}${mature} LIMIT ${PAGE_SIZE + 1})`,
		since,
		...q.flairs
	);
	return r?.c ?? 0;
}

/** Column, partial index and time window for each community sort. */
const COMMUNITY_SORT: Record<
	CommunityPostSort,
	{ col: string; key: (p: PostRow) => number; index: string; window: boolean }
> = {
	hot: { col: 'p.hot_score', key: (p) => p.hot_score, index: 'posts_community_hot', window: false },
	active: {
		col: 'p.last_activity_at',
		key: (p) => p.last_activity_at,
		index: 'posts_community_active',
		window: false
	},
	new: {
		col: 'p.created_at',
		key: (p) => p.created_at,
		index: 'posts_community_created',
		window: false
	},
	top: { col: 'p.score', key: (p) => p.score, index: 'posts_community_score', window: true },
	controversial: {
		col: 'p.controversy',
		key: (p) => p.controversy ?? 0,
		index: 'posts_community_controversy',
		window: true
	}
};

/**
 * A community's own feed (build-spec › Community page): Hot, Active (latest comment), New,
 * Top or Controversial over the community's indexes, plus up to 3 pinned posts on the first
 * page. Top and Controversial look at the past month. Posts removed from the community
 * (community_hidden) never show here.
 */
export async function loadCommunityFeed(
	env: Env,
	db: Db,
	me: SessionUser | null,
	communityId: string,
	sort: CommunityPostSort,
	cursor: string | null,
	now = Date.now()
): Promise<FeedPage & { pinned: PostCardData[] }> {
	const c = decodeCursor(cursor);
	if (c && !/^\d+$/.test(c.id)) return { items: [], pinned: [], nextCursor: null, rowsRead: 0 };
	const mature = canSeeMature(me) ? '' : ' AND p.is_mature = 0';
	const base = `p.community_id = ? AND p.status = 'live' AND p.community_hidden = 0${mature}`;
	const { col, key, index, window } = COMMUNITY_SORT[sort];
	// Pinned posts lead page 1 and never come back on later pages (L2).
	const notPinned = c ? ' AND p.community_pinned = 0' : '';
	const since = window ? ` AND p.created_at >= ${now - WINDOW_MS.month!}` : '';
	const rows = await db.all<PostRow>(
		`SELECT ${POST_COLUMNS} FROM posts p INDEXED BY ${index}
		  WHERE ${base}${since}${notPinned} ${c ? `AND (${col}, p.seq) < (?, ?)` : ''}
		  ORDER BY ${col} DESC, p.seq DESC LIMIT ?`,
		communityId,
		...(c ? [c.k, Number(c.id)] : []),
		PAGE_SIZE + 1
	);
	const pinnedRows = cursor
		? []
		: await db.all<PostRow>(
				`SELECT ${POST_COLUMNS} FROM posts p INDEXED BY posts_community_pinned
				  WHERE p.community_id = ? AND p.community_pinned = 1 AND p.status = 'live' AND p.community_hidden = 0${mature}
				  ORDER BY p.created_at DESC LIMIT 3`,
				communityId
			);
	const pinnedIds = new Set(pinnedRows.map((p) => p.id));
	const page = await finish(
		db,
		[...pinnedRows, ...rows.filter((p) => !pinnedIds.has(p.id))].slice(
			0,
			PAGE_SIZE + 1 + pinnedRows.length
		),
		(p) => ({ k: key(p), id: String(p.seq) })
	);
	// finish() pages by PAGE_SIZE over the merged list; recompute the cursor from the main rows.
	const main = rows.slice(0, PAGE_SIZE);
	const last = main.at(-1);
	page.nextCursor =
		rows.length > PAGE_SIZE && last ? encodeCursor({ k: key(last), id: String(last.seq) }) : null;
	page.posts = [...pinnedRows, ...main.filter((p) => !pinnedIds.has(p.id))];
	const personal = await personalise(env, db, me, page);
	return {
		items: personal.items.filter((p) => !pinnedIds.has(p.id)),
		pinned: personal.items.filter((p) => pinnedIds.has(p.id)),
		nextCursor: page.nextCursor,
		rowsRead: db.rowsRead
	};
}

/** Feed cards for posts already chosen by the caller, in the given order (bookmarks, lists). */
export async function cardsFor(
	env: Env,
	db: Db,
	me: SessionUser | null,
	rows: PostRow[]
): Promise<PostCardData[]> {
	const shared = await finish(db, rows.slice(0, PAGE_SIZE), (p) => ({ k: p.created_at, id: p.id }));
	return (await personalise(env, db, me, shared)).items;
}
