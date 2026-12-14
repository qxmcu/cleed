// /bookmarks (build-spec › Routes: "Saved items"): the member's saved posts and news, newest
// save first, 25 a page with a keyset cursor on (saved time, target).
import type { Db } from '../db.ts';
import type { SessionUser } from '../auth/session.ts';
import type { PostCardData } from '../../shared/view-types.ts';
import { POST_COLUMNS, type PostRow } from './view.ts';
import { PAGE_SIZE, cardsFor } from './feed.ts';
import { visiblePostSql } from './visibility.ts';
import { b64url } from '../keys.ts';
import { newsPath } from '../news/feed.ts';

export const BOOKMARK_TABS = ['posts', 'news'] as const;
export type BookmarkTab = (typeof BOOKMARK_TABS)[number];

type Cursor = { at: number; target: string };
const enc = (c: Cursor) => b64url.encode(new TextEncoder().encode(`${c.at}|${c.target}`));
function dec(s: string | null): Cursor | null {
	if (!s || s.length > 120) return null;
	try {
		const [at, target] = new TextDecoder().decode(b64url.decode(s)).split('|');
		const n = Number(at);
		if (!Number.isFinite(n) || !target || !/^(post|news):[0-9A-Z]{26}$/.test(target)) return null;
		return { at: n, target };
	} catch {
		return null;
	}
}

export type SavedNews = {
	id: string;
	url: string;
	title: string;
	source: string;
	savedAt: number;
};

export type BookmarkPage = {
	posts: PostCardData[];
	news: SavedNews[];
	nextCursor: string | null;
};

export async function loadBookmarks(
	env: Env,
	db: Db,
	me: SessionUser,
	tab: BookmarkTab,
	cursor: string | null
): Promise<BookmarkPage> {
	const c = dec(cursor);
	const prefix = tab === 'posts' ? 'post:' : 'news:';
	const saved = await db.all<{ target: string; created_at: number }>(
		`SELECT target, created_at FROM bookmarks INDEXED BY bookmarks_user_created
		  WHERE user_id = ? AND target >= ? AND target < ? ${c ? 'AND (created_at, target) < (?, ?)' : ''}
		  ORDER BY created_at DESC, target DESC LIMIT ?`,
		me.id,
		prefix,
		prefix.slice(0, -1) + ';',
		...(c ? [c.at, c.target] : []),
		PAGE_SIZE + 1
	);
	const more = saved.length > PAGE_SIZE;
	const page = saved.slice(0, PAGE_SIZE);
	const nextCursor = more
		? enc({ at: page.at(-1)!.created_at, target: page.at(-1)!.target })
		: null;
	const ids = page.map((b) => b.target.slice(5));
	if (!ids.length) return { posts: [], news: [], nextCursor: null };

	if (tab === 'news') {
		const rows = await db.all<{ id: string; slug: string | null; title: string; source: string }>(
			`SELECT n.id, n.slug, n.title, s.name AS source FROM news_items n
			   JOIN news_sources s ON s.id = n.source_id WHERE n.id IN (${ids.map(() => '?').join(',')})`,
			...ids
		);
		const byId = new Map(rows.map((r) => [r.id, r]));
		const news = page.flatMap((b) => {
			const n = byId.get(b.target.slice(5));
			return n
				? [{ id: n.id, url: newsPath(n), title: n.title, source: n.source, savedAt: b.created_at }]
				: [];
		});
		return { posts: [], news, nextCursor };
	}

	const visible = visiblePostSql(me);
	const rows = await db.all<PostRow>(
		`SELECT ${POST_COLUMNS} FROM posts p WHERE p.id IN (${ids.map(() => '?').join(',')}) AND ${visible.sql}`,
		...ids,
		...visible.params
	);
	const byId = new Map(rows.map((r) => [r.id, r]));
	// Keep the order of saving; posts that were deleted or are no longer visible drop out.
	const ordered = ids.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : []));
	return { posts: await cardsFor(env, db, me, ordered), news: [], nextCursor };
}
