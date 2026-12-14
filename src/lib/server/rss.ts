// RSS 2.0 feeds: every public community (/c/<slug>/rss.xml), every adult profile that allows
// search engines (/@<handle>/rss.xml) and the news page (/news/rss.xml). Each feed is the 25
// newest public items, built with one indexed query and cached at the edge for 15 minutes, so
// a feed reader polling every few minutes costs almost nothing. Mature, held, removed and
// reposted posts, private communities and under-18 profiles never appear. Text is the
// swear-masked version, since a feed has no viewer settings.
import { plainExcerpt } from './content/markdown.ts';
import { postUrl } from './content/posts.ts';
import { newsPath } from './news/feed.ts';

export const RSS_ITEMS = 25;
export const RSS_CACHE_SECONDS = 900;

export type RssItem = {
	title: string;
	path: string;
	description: string;
	at: number;
	author?: string;
};
export type RssChannel = { title: string; path: string; description: string; items: RssItem[] };

const xml = (s: string) =>
	s.replace(
		/[<>&'"]/g,
		(c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]!
	);
// Control characters other than tab and newlines aren't allowed in XML 1.0.
// eslint-disable-next-line no-control-regex
const clean = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');

export function rssDocument(origin: string, selfPath: string, ch: RssChannel): string {
	const items = ch.items
		.map((i) => {
			const link = origin + i.path;
			return `<item><title>${xml(clean(i.title))}</title><link>${xml(link)}</link><guid isPermaLink="true">${xml(link)}</guid><pubDate>${new Date(i.at).toUTCString()}</pubDate>${i.author ? `<dc:creator>${xml(clean(i.author))}</dc:creator>` : ''}<description>${xml(clean(i.description))}</description></item>`;
		})
		.join('');
	return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel><title>${xml(clean(ch.title))}</title><link>${xml(origin + ch.path)}</link><description>${xml(clean(ch.description))}</description><language>en</language><atom:link href="${xml(origin + selfPath)}" rel="self" type="application/rss+xml"/>${items}</channel></rss>
`;
}

type PostRow = {
	id: string;
	slug: string;
	type: string;
	title: string | null;
	body_masked: string;
	created_at: number;
	author: string;
};

const POST_FIELDS = `p.id, p.slug, p.type, coalesce(p.title, (SELECT b.name FROM builds b WHERE b.post_id = p.id)) AS title,
	p.body_masked, p.created_at, u.display_name AS author`;
// Public, live, original posts by an active member, outside private communities.
const PUBLIC_POST = `p.status = 'live' AND p.is_mature = 0 AND p.repost = 0 AND p.listed = 1
	AND p.community_hidden = 0 AND u.status IN ('active', 'cooloff')
	AND (p.community_id IS NULL OR NOT EXISTS (SELECT 1 FROM communities c
	     WHERE c.id = p.community_id AND c.visibility = 'private'))`;

function postItem(p: PostRow): RssItem {
	const excerpt = plainExcerpt(p.body_masked, 280);
	return {
		title: p.title || plainExcerpt(p.body_masked, 80) || 'Post',
		path: postUrl(p),
		description: excerpt,
		at: p.created_at,
		author: p.author
	};
}

export async function communityChannel(db: D1Database, slug: string): Promise<RssChannel | null> {
	const c = await db
		.prepare(
			"SELECT id, slug, name, one_liner FROM communities WHERE slug = ? AND visibility = 'public'"
		)
		.bind(slug)
		.first<{ id: string; slug: string; name: string; one_liner: string | null }>();
	if (!c) return null;
	const { results } = await db
		.prepare(
			`SELECT ${POST_FIELDS} FROM posts p INDEXED BY posts_community_created JOIN users u ON u.id = p.author_id
			  WHERE p.community_id = ? AND ${PUBLIC_POST}
			  ORDER BY p.created_at DESC LIMIT ${RSS_ITEMS}`
		)
		.bind(c.id)
		.all<PostRow>();
	return {
		title: `${c.name} · cleed.`,
		path: `/c/${c.slug}`,
		description: c.one_liner || `New posts in c/${c.slug} on Cleed.`,
		items: results.map(postItem)
	};
}

export async function profileChannel(db: D1Database, handle: string): Promise<RssChannel | null> {
	const u = await db
		.prepare(
			`SELECT id, handle, display_name FROM users
			  WHERE handle = ? AND status IN ('active', 'cooloff') AND age_band = '18+'
			    AND coalesce(json_extract(prefs, '$.searchIndex'), 1) != 0`
		)
		.bind(handle)
		.first<{ id: string; handle: string; display_name: string }>();
	if (!u) return null;
	const { results } = await db
		.prepare(
			`SELECT ${POST_FIELDS} FROM posts p INDEXED BY posts_author_created JOIN users u ON u.id = p.author_id
			  WHERE p.author_id = ? AND ${PUBLIC_POST}
			  ORDER BY p.created_at DESC LIMIT ${RSS_ITEMS}`
		)
		.bind(u.id)
		.all<PostRow>();
	return {
		title: `${u.display_name} (@${u.handle}) · cleed.`,
		path: `/@${u.handle}`,
		description: `Posts and builds by @${u.handle} on Cleed.`,
		items: results.map(postItem)
	};
}

export async function newsChannel(db: D1Database): Promise<RssChannel> {
	const { results } = await db
		.prepare(
			`SELECT n.id, n.slug, n.title, n.excerpt, n.ai_brief, n.published_at, s.name AS source
			   FROM news_items n INDEXED BY news_items_published JOIN news_sources s ON s.id = n.source_id
			  ORDER BY n.published_at DESC, n.seq DESC LIMIT ${RSS_ITEMS}`
		)
		.all<{
			id: string;
			slug: string | null;
			title: string;
			excerpt: string | null;
			ai_brief: string | null;
			published_at: number;
			source: string;
		}>();
	return {
		title: 'News · cleed.',
		path: '/news',
		description: 'Tech news for builders, from sources Cleed follows.',
		items: results.map((n) => ({
			title: n.title,
			path: newsPath(n),
			description: n.ai_brief || n.excerpt || '',
			at: n.published_at,
			author: n.source
		}))
	};
}

/**
 * Serves a feed through the Workers Cache API (where present). `build` runs only on a miss and
 * returns null for a feed that doesn't exist (404, cached too so it can't be used to hammer D1).
 */
export async function serveRss(
	origin: string,
	selfPath: string,
	build: () => Promise<RssChannel | null>
): Promise<Response> {
	const cache = (globalThis as { caches?: { default?: Cache } }).caches?.default;
	const key = new Request(`${origin}${selfPath}`, { method: 'GET' });
	const hit = await cache?.match(key);
	// Cached responses have immutable headers; copy so the shared hooks can add theirs.
	if (hit) return new Response(hit.body, hit);
	const ch = await build();
	const res = ch
		? new Response(rssDocument(origin, selfPath, ch), {
				headers: {
					'content-type': 'application/rss+xml; charset=utf-8',
					'cache-control': `public, max-age=${RSS_CACHE_SECONDS}`
				}
			})
		: new Response('Not found', {
				status: 404,
				headers: {
					'content-type': 'text/plain; charset=utf-8',
					'cache-control': `public, max-age=${RSS_CACHE_SECONDS}`
				}
			});
	await cache?.put(key, res.clone());
	return res;
}
