// The right rail on feed pages (members only): a few cards picked per visit from a feature tip,
// Ship Friday status, trending posts, latest news and suggested people. Shared cards are cached
// for 10 minutes with the Workers Cache API, so a rail costs one or two small queries.
import type { SessionUser } from '../auth/session.ts';
import type { Db } from '../db.ts';
import { suggestions } from '../onboarding.ts';
import { entriesOpen, helpfulThisWeek, istWeek, latestScoredWeek } from './ship-friday.ts';
import { SHOW_SHIP_FRIDAY } from '../../shared/features.ts';

const TTL_S = 600;
const CARDS = 3;

export const TIPS = [
	{
		text: 'Turn on push or connect Telegram to hear about feedback as it comes in.',
		href: '/settings/notifications'
	},
	...(SHOW_SHIP_FRIDAY
		? [
				{
					text: 'Give two helpful full reviews in a week to enter Ship Friday.',
					href: '/ship-friday'
				}
			]
		: []),
	{
		text: 'Re-import your public repos as builds from Settings › Connections.',
		href: '/settings/connections'
	},
	{ text: 'Pin your best builds to the top of your profile.', href: '/settings/profile' },
	{
		text: 'Every moderation action is listed, without names, in the public modlog.',
		href: '/modlog'
	},
	{
		text: 'Add your experience and education to your profile, or import them from LinkedIn.',
		href: '/settings/profile'
	}
];

export type RailCard =
	| { kind: 'tip'; text: string; href: string }
	| { kind: 'ship_friday'; open: boolean; helpful: number; week: string; lastWeek: string | null }
	| {
			kind: 'trending';
			posts: { id: string; slug: string | null; title: string; comments: number }[];
	  }
	| { kind: 'news'; items: { id: string; slug: string | null; title: string; source: string }[] }
	| {
			kind: 'people';
			people: { id: string; handle: string; name: string; oneLiner: string | null }[];
	  };

type Shared = {
	trending: Extract<RailCard, { kind: 'trending' }>['posts'];
	news: Extract<RailCard, { kind: 'news' }>['items'];
	lastWeek: string | null;
};

function edgeCache(): Cache | null {
	const c = (globalThis as { caches?: CacheStorage & { default?: Cache } }).caches;
	return c?.default ?? null;
}

async function shared(
	db: Db,
	now: number,
	waitUntil?: (p: Promise<unknown>) => void
): Promise<Shared> {
	const cache = edgeCache();
	const key = new Request('https://rail-cache.cleed.invalid/v1');
	const hit = cache ? await cache.match(key) : undefined;
	if (hit) return (await hit.json()) as Shared;
	const [trending, news, lastWeek] = await Promise.all([
		db.all<{ id: string; slug: string | null; title: string; comments: number }>(
			`SELECT id, slug, coalesce(title, substr(body_masked, 1, 80)) AS title, comment_count AS comments
			 FROM posts INDEXED BY posts_status_hot WHERE status = 'live' AND listed = 1 AND is_mature = 0 AND community_hidden = 0
			 AND created_at > ? ORDER BY hot_score DESC LIMIT 4`,
			now - 7 * 86_400_000
		),
		db
			.all<{ id: string; slug: string | null; title: string; source: string }>(
				`SELECT n.id, n.slug, n.title, s.name AS source FROM news_items n JOIN news_sources s ON s.id = n.source_id
				 ORDER BY n.published_at DESC LIMIT 3`
			)
			.catch(() => []),
		latestScoredWeek(db)
	]);
	const value: Shared = { trending, news, lastWeek };
	if (cache) {
		const put = cache.put(
			key,
			new Response(JSON.stringify(value), {
				headers: { 'content-type': 'application/json', 'cache-control': `max-age=${TTL_S}` }
			})
		);
		if (waitUntil) waitUntil(put);
		else await put;
	}
	return value;
}

/** Picks the cards for this visit: a different mix each time, never the same card twice. */
export function pickCards(available: RailCard['kind'][], random = Math.random): RailCard['kind'][] {
	const pool = [...available];
	for (let i = pool.length - 1; i > 0; i--) {
		const j = Math.floor(random() * (i + 1));
		[pool[i], pool[j]] = [pool[j]!, pool[i]!];
	}
	return pool.slice(0, CARDS);
}

export async function railCards(
	env: Env,
	db: Db,
	me: SessionUser,
	waitUntil?: (p: Promise<unknown>) => void,
	now = Date.now(),
	random = Math.random
): Promise<RailCard[]> {
	const s = await shared(db, now, waitUntil);
	const available: RailCard['kind'][] = ['tip', 'people'];
	if (SHOW_SHIP_FRIDAY) available.push('ship_friday');
	if (s.trending.length) available.push('trending');
	if (s.news.length) available.push('news');
	const picked = pickCards(available, random);
	const cards: RailCard[] = [];
	for (const kind of picked) {
		if (kind === 'tip') {
			const tip = TIPS[Math.floor(random() * TIPS.length)]!;
			cards.push({ kind, text: tip.text, href: tip.href });
		} else if (kind === 'trending') cards.push({ kind, posts: s.trending.slice(0, 3) });
		else if (kind === 'news') cards.push({ kind, items: s.news });
		else if (kind === 'ship_friday') {
			const open = entriesOpen(now);
			cards.push({
				kind,
				open,
				helpful: await helpfulThisWeek(env, me.id, now),
				week: istWeek(now),
				lastWeek: s.lastWeek
			});
		} else if (kind === 'people') {
			// Teens get no behavioural personalisation; interest-based people suggestions are skipped.
			if (me.ageBand === '14-17') continue;
			const { people } = await suggestions(db, me);
			const ids = people.map((p) => p.id);
			const followed = ids.length
				? new Set(
						(
							await db.all<{ id: string }>(
								`SELECT followee_id AS id FROM follows WHERE follower_id = ? AND followee_type = 'user'
								 AND followee_id IN (SELECT value FROM json_each(?))`,
								me.id,
								JSON.stringify(ids)
							)
						).map((r) => r.id)
					)
				: new Set<string>();
			const fresh = people.filter((p) => !followed.has(p.id)).slice(0, 3);
			if (fresh.length)
				cards.push({
					kind,
					people: fresh.map((p) => ({
						id: p.id,
						handle: p.handle,
						name: p.displayName,
						oneLiner: p.oneLiner
					}))
				});
		}
	}
	return cards;
}
