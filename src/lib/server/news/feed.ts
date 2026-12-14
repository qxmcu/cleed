// Reading news (build-spec › Screens › News, API › News): For you, Latest and Most discussed,
// filter chips, the item page, "Less like this" and the once-per-session read sync.
import { visiblePostSql } from '../content/visibility.ts';
import type { SessionUser } from '../auth/session.ts';
import type { Db } from '../db.ts';
import { ApiError, errors } from '../errors.ts';
import { isInterest } from '../../shared/interests.ts';
import {
	NEWS_KEEP_MS,
	NEWS_PAGE,
	forYouScore,
	topicLabel,
	type NewsTab
} from '../../shared/news.ts';
import type { NewsCardData } from '../../shared/view-types.ts';

const FOR_YOU_WINDOW_MS = 7 * 86_400_000;
const FOR_YOU_CANDIDATES = 200;
export const READ_SYNC_GAP_MS = 30 * 60_000;
const WEIGHT_MIN = 0.2;
const WEIGHT_MAX = 3;

type ItemRow = {
	seq: number;
	id: string;
	slug: string | null;
	url: string;
	title: string;
	excerpt: string | null;
	ai_brief: string | null;
	topics: string;
	published_at: number;
	discussion_count: number;
	tier: 'A' | 'B';
	source: string;
	weight: number;
};

const ITEM_COLUMNS = `n.seq, n.id, n.slug, n.url, n.title, n.excerpt, n.ai_brief, n.topics, n.published_at,
	n.discussion_count, s.tier, s.name AS source, s.weight`;

export const newsPath = (i: { id: string; slug: string | null }) =>
	`/news/${i.id}/${i.slug || 'item'}`;

function parseTopics(s: string): string[] {
	try {
		const v = JSON.parse(s) as unknown;
		return Array.isArray(v) ? v.filter((t): t is string => typeof t === 'string') : [];
	} catch {
		return [];
	}
}

function toCard(r: ItemRow, bookmarks: Set<string>, why: string | null = null): NewsCardData {
	return {
		id: r.id,
		url: newsPath(r),
		sourceUrl: r.url,
		tier: r.tier,
		source: r.source,
		title: r.title,
		excerpt: r.excerpt,
		brief: r.ai_brief,
		topics: parseTopics(r.topics).map(topicLabel),
		topicIds: parseTopics(r.topics),
		publishedAt: r.published_at,
		discussionCount: r.discussion_count,
		bookmarked: bookmarks.has(r.id),
		whyInterest: why
	};
}

async function bookmarksFor(db: Db, me: SessionUser | null, ids: string[]) {
	if (!me || !ids.length) return new Set<string>();
	const rows = await db.all<{ target: string }>(
		`SELECT target FROM bookmarks WHERE user_id = ? AND target IN (${ids.map(() => '?').join(',')})`,
		me.id,
		...ids.map((id) => `news:${id}`)
	);
	return new Set(rows.map((r) => r.target.slice(5)));
}

export async function interestWeights(db: Db, userId: string) {
	const rows = await db.all<{ topic: string; weight: number }>(
		'SELECT topic, weight FROM interests WHERE user_id = ? LIMIT 20',
		userId
	);
	return Object.fromEntries(rows.map((r) => [r.topic, r.weight])) as Record<string, number>;
}

export type NewsPage = {
	tab: NewsTab;
	topic: string;
	items: NewsCardData[];
	nextCursor: string | null;
	noInterests?: boolean;
};

const num = (s: string | undefined) => (s && /^\d{1,16}$/.test(s) ? Number(s) : null);

export async function listNews(
	db: Db,
	me: SessionUser | null,
	opts: { tab: NewsTab; topic: string; cursor: string | null },
	now = Date.now()
): Promise<NewsPage> {
	const topic = opts.topic && isInterest(opts.topic) ? opts.topic : '';
	const base = { tab: opts.tab, topic };
	if (opts.tab === 'for-you') {
		if (!me) throw errors.unauthorized();
		return forYou(db, me, topic, opts.cursor, now);
	}
	const parts = (opts.cursor ?? '').split('.');
	let rows: ItemRow[];
	if (opts.tab === 'latest') {
		const [at, seq] = [num(parts[0]), num(parts[1])];
		const keyset = at !== null && seq !== null;
		rows = topic
			? await db.all<ItemRow>(
					`SELECT ${ITEM_COLUMNS} FROM news_topics t JOIN news_items n ON n.seq = t.item_seq
					   JOIN news_sources s ON s.id = n.source_id
					  WHERE t.topic = ? ${keyset ? 'AND (t.published_at, t.item_seq) < (?, ?)' : ''}
					  ORDER BY t.published_at DESC, t.item_seq DESC LIMIT ?`,
					topic,
					...(keyset ? [at, seq] : []),
					NEWS_PAGE + 1
				)
			: await db.all<ItemRow>(
					`SELECT ${ITEM_COLUMNS} FROM news_items n INDEXED BY news_items_published
					   JOIN news_sources s ON s.id = n.source_id
					  ${keyset ? 'WHERE (n.published_at, n.seq) < (?, ?)' : ''}
					  ORDER BY n.published_at DESC, n.seq DESC LIMIT ?`,
					...(keyset ? [at, seq] : []),
					NEWS_PAGE + 1
				);
	} else {
		const [count, at, seq] = [num(parts[0]), num(parts[1]), num(parts[2])];
		const keyset = count !== null && at !== null && seq !== null;
		rows = await db.all<ItemRow>(
			`SELECT ${ITEM_COLUMNS} FROM news_items n INDEXED BY news_items_discussed
			   JOIN news_sources s ON s.id = n.source_id
			  WHERE n.discussion_count > 0 AND n.published_at > ?
			  ${topic ? 'AND EXISTS (SELECT 1 FROM news_topics t WHERE t.item_seq = n.seq AND t.topic = ?)' : ''}
			  ${keyset ? 'AND (n.discussion_count, n.published_at, n.seq) < (?, ?, ?)' : ''}
			  ORDER BY n.discussion_count DESC, n.published_at DESC, n.seq DESC LIMIT ?`,
			now - NEWS_KEEP_MS,
			...(topic ? [topic] : []),
			...(keyset ? [count, at, seq] : []),
			NEWS_PAGE + 1
		);
	}
	const page = rows.slice(0, NEWS_PAGE);
	const last = page.at(-1);
	const bookmarks = await bookmarksFor(
		db,
		me,
		page.map((r) => r.id)
	);
	return {
		...base,
		items: page.map((r) => toCard(r, bookmarks)),
		nextCursor:
			rows.length > NEWS_PAGE && last
				? opts.tab === 'latest'
					? `${last.published_at}.${last.seq}`
					: `${last.discussion_count}.${last.published_at}.${last.seq}`
				: null
	};
}

/**
 * For you: items from the last 7 days in the member's interests, ranked by topic match ×
 * freshness × source weight × discussion boost. The cursor keeps the ranking time so pages
 * stay stable while scrolling.
 */
async function forYou(
	db: Db,
	me: SessionUser,
	topic: string,
	cursor: string | null,
	nowArg: number
): Promise<NewsPage> {
	const parts = (cursor ?? '').split('_');
	const cursorNow = num(parts[0]);
	const now = cursorNow ?? nowArg;
	const afterScore = parts[1] !== undefined ? Number(parts[1]) : null;
	const afterSeq = num(parts[2]);
	const weights = await interestWeights(db, me.id);
	const topics = Object.keys(weights).filter((t) => !topic || t === topic);
	if (!topics.length)
		return { tab: 'for-you', topic, items: [], nextCursor: null, noInterests: !topic };
	const [rows, hidden] = await db.batchAll<ItemRow & { item_id: string }>([
		{
			sql: `SELECT ${ITEM_COLUMNS} FROM news_items n JOIN news_sources s ON s.id = n.source_id
			       WHERE n.seq IN (SELECT item_seq FROM news_topics
			                        WHERE topic IN (${topics.map(() => '?').join(',')}) AND published_at > ?
			                        ORDER BY published_at DESC LIMIT ?)`,
			params: [...topics, now - FOR_YOU_WINDOW_MS, FOR_YOU_CANDIDATES]
		},
		{
			sql: 'SELECT item_id FROM news_hidden WHERE user_id = ? ORDER BY created_at DESC LIMIT 200',
			params: [me.id]
		}
	]);
	const hiddenIds = new Set(hidden!.map((h) => h.item_id));
	const scoped = topic ? { [topic]: weights[topic]! } : weights;
	const ranked = rows!
		.filter((r) => !hiddenIds.has(r.id))
		.map((r) => {
			const t = parseTopics(r.topics);
			return {
				r,
				t,
				score: forYouScore(
					{
						topics: t,
						publishedAt: r.published_at,
						discussionCount: r.discussion_count,
						sourceWeight: r.weight
					},
					scoped,
					now
				)
			};
		})
		.filter((x) => x.score > 0)
		.sort((a, b) => b.score - a.score || b.r.seq - a.r.seq);
	const start =
		afterScore !== null && afterSeq !== null
			? ranked.findIndex(
					(x) => x.score < afterScore || (x.score === afterScore && x.r.seq < afterSeq)
				)
			: 0;
	const page = start < 0 ? [] : ranked.slice(start, start + NEWS_PAGE);
	const bookmarks = await bookmarksFor(
		db,
		me,
		page.map((x) => x.r.id)
	);
	const last = page.at(-1);
	return {
		tab: 'for-you',
		topic,
		items: page.map(({ r, t }) => {
			const best = t
				.filter((x) => scoped[x])
				.sort((a, b) => (scoped[b] ?? 0) - (scoped[a] ?? 0))[0];
			return toCard(r, bookmarks, best ? topicLabel(best) : null);
		}),
		nextCursor:
			last && start + NEWS_PAGE < ranked.length ? `${now}_${last.score}_${last.r.seq}` : null
	};
}

export type NewsItemPage = {
	item: NewsCardData & {
		body: string | null;
		licence: string;
		credit: string | null;
		sourceFailing: boolean;
	};
	discussions: {
		id: string;
		url: string;
		title: string;
		author: string;
		comments: number;
		createdAt: number;
	}[];
};

export async function newsItem(
	db: Db,
	me: SessionUser | null,
	id: string
): Promise<NewsItemPage | null> {
	const row = await db.first<
		ItemRow & { body: string | null; licence: string; credit: string | null; status: string | null }
	>(
		`SELECT ${ITEM_COLUMNS}, n.body, s.licence, s.credit, s.last_fetch_status AS status
		   FROM news_items n JOIN news_sources s ON s.id = n.source_id WHERE n.id = ?`,
		id
	);
	if (!row) return null;
	const vis = visiblePostSql(me);
	const [discussions, bookmarks] = await Promise.all([
		db.all<{
			id: string;
			slug: string;
			title: string;
			author: string;
			comments: number;
			created_at: number;
		}>(
			`SELECT p.id, p.slug, coalesce(p.title, substr(p.body_masked, 1, 80)) AS title,
			        u.display_name AS author, p.comment_count AS comments, p.created_at
			   FROM posts p INDEXED BY posts_news_live JOIN users u ON u.id = p.author_id
			  WHERE p.news_item_id = ? AND p.repost = 0 AND p.listed = 1 AND p.is_mature = 0 AND ${vis.sql}
			  ORDER BY p.created_at DESC LIMIT 25`,
			id,
			...vis.params
		),
		bookmarksFor(db, me, [id])
	]);
	return {
		item: {
			...toCard(row, bookmarks),
			// Tier B never has a body; this guard keeps it that way if a row ever did.
			body: row.tier === 'A' ? row.body : null,
			licence: row.licence,
			credit: row.credit,
			sourceFailing: !!row.status && row.status.startsWith('failed')
		},
		discussions: discussions.map((d) => ({
			id: d.id,
			url: `/p/${d.id}/${d.slug}`,
			title: d.title,
			author: d.author,
			comments: d.comments,
			createdAt: d.created_at
		}))
	};
}

/** "Less like this": hides the item, and for adults lowers the weight of its topics. */
export async function lessLikeThis(env: Env, me: SessionUser, id: string, now = Date.now()) {
	const row = await env.DB.prepare('SELECT topics FROM news_items WHERE id = ?')
		.bind(id)
		.first<{ topics: string }>();
	if (!row) throw errors.notFound();
	const statements = [
		env.DB.prepare(
			'INSERT OR IGNORE INTO news_hidden (user_id, item_id, created_at) VALUES (?, ?, ?)'
		).bind(me.id, id, now)
	];
	// Teens keep exactly the interests they picked: only the item is hidden.
	if (me.ageBand === '18+') {
		for (const t of parseTopics(row.topics).filter(isInterest)) {
			statements.push(
				env.DB.prepare(
					'UPDATE interests SET weight = max(?, weight * 0.7) WHERE user_id = ? AND topic = ?'
				).bind(WEIGHT_MIN, me.id, t)
			);
		}
	}
	await env.DB.batch(statements);
	return { hidden: true };
}

/**
 * "Learn from what I read" (adults who opted in): the browser tallies opens and Discuss clicks
 * per topic and sends them once per session. Each sync nudges existing interest weights by at
 * most +0.25 per topic.
 */
export async function syncReads(env: Env, me: SessionUser, raw: unknown, now = Date.now()) {
	if (me.ageBand !== '18+') throw errors.forbidden();
	if (!me.prefs.personalise)
		throw new ApiError(409, 'personalisation_off', 'Learning from what you read is off.');
	const tally = raw && typeof raw === 'object' ? (raw as { topics?: unknown }).topics : null;
	if (!tally || typeof tally !== 'object') throw errors.badRequest();
	const entries = Object.entries(tally as Record<string, unknown>)
		.filter(([t, n]) => isInterest(t) && typeof n === 'number' && n > 0)
		.slice(0, 11) as [string, number][];
	const statements = [
		env.DB.prepare(
			'UPDATE users SET news_synced_at = ? WHERE id = ? AND (news_synced_at IS NULL OR news_synced_at < ?)'
		).bind(now, me.id, now - READ_SYNC_GAP_MS),
		...entries.map(([t, n]) =>
			env.DB.prepare(
				`UPDATE interests SET weight = min(?, weight + ?) WHERE user_id = ? AND topic = ?
				   AND (SELECT news_synced_at FROM users WHERE id = ?) = ?`
			).bind(WEIGHT_MAX, Math.min(0.25, 0.05 * Math.floor(n)), me.id, t, me.id, now)
		)
	];
	const res = await env.DB.batch(statements);
	return { synced: (res[0]?.meta.changes ?? 0) > 0 };
}

export async function bookmarkNews(env: Env, me: SessionUser, id: string, on: boolean) {
	if (on) {
		const exists = await env.DB.prepare('SELECT 1 FROM news_items WHERE id = ?').bind(id).first();
		if (!exists) throw errors.notFound();
		await env.DB.prepare(
			'INSERT OR IGNORE INTO bookmarks (user_id, target, created_at) VALUES (?, ?, ?)'
		)
			.bind(me.id, `news:${id}`, Date.now())
			.run();
	} else {
		await env.DB.prepare('DELETE FROM bookmarks WHERE user_id = ? AND target = ?')
			.bind(me.id, `news:${id}`)
			.run();
	}
	return { bookmarked: on };
}

/** The news card attached to a post (editor preview and post pages). */
export async function attachedNews(db: Db, id: string) {
	const row = await db.first<ItemRow>(
		`SELECT ${ITEM_COLUMNS} FROM news_items n JOIN news_sources s ON s.id = n.source_id WHERE n.id = ?`,
		id
	);
	return row ? toCard(row, new Set()) : null;
}
