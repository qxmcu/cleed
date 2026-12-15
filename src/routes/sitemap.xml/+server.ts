// sitemap.xml (build-spec › QA › SEO): recent public posts and builds, adult profiles, public
// communities and news pages, on the public origin. Teen profiles, Mature, held and removed
// posts and private communities are left out. Cached for an hour at the edge.
import { env } from 'cloudflare:workers';
import type { RequestHandler } from './$types';

const LIMIT = 2000;

const xmlEscape = (s: string) =>
	s.replace(
		/[<>&'"]/g,
		(c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]!
	);

export const GET: RequestHandler = async () => {
	const cache = (globalThis as { caches?: { default?: Cache } }).caches?.default;
	const key = new Request(new URL('/sitemap.xml', env.PUBLIC_ORIGIN).href, { method: 'GET' });
	const hit = await cache?.match(key);
	// Cached responses have immutable headers; copy so the shared hooks can add theirs.
	if (hit) return new Response(hit.body, hit);

	const [posts, people, communities, news] = await env.DB.batch([
		env.DB.prepare(
			`SELECT p.id, p.slug, p.type, p.created_at, p.last_activity_at FROM posts p
			   LEFT JOIN communities c ON c.id = p.community_id
			  WHERE p.status = 'live' AND p.is_mature = 0 AND p.repost = 0 AND p.community_hidden = 0
			    AND (p.community_id IS NULL OR c.visibility = 'public')
			  ORDER BY p.created_at DESC LIMIT ${LIMIT}`
		),
		env.DB.prepare(
			`SELECT handle, updated_at, created_at FROM users
			  WHERE status = 'active' AND age_band = '18+'
			    AND coalesce(json_extract(prefs, '$.searchIndex'), 1) != 0 LIMIT ${LIMIT}`
		),
		env.DB.prepare(
			"SELECT slug, last_post_at FROM communities WHERE archived = 0 AND visibility = 'public' LIMIT 500"
		),
		env.DB.prepare(
			`SELECT id, slug, published_at FROM news_items ORDER BY published_at DESC LIMIT 500`
		)
	]);
	const day = (ms: number | null | undefined) =>
		ms ? new Date(ms).toISOString().slice(0, 10) : null;
	const urls: { loc: string; mod: string | null }[] = [
		{ loc: '/', mod: null },
		{ loc: '/news', mod: null },
		{ loc: '/c', mod: null },
		{ loc: '/discover', mod: null },
		{ loc: '/about', mod: null },
		{ loc: '/features', mod: null },
		{ loc: '/support', mod: null },
		{ loc: '/promises', mod: null }
	];
	for (const p of posts!.results as {
		id: string;
		slug: string;
		type: string;
		created_at: number;
		last_activity_at: number | null;
	}[])
		urls.push({
			loc: `${p.type === 'build' ? '/b' : '/p'}/${p.id}${p.slug ? `/${p.slug}` : ''}`,
			mod: day(p.last_activity_at ?? p.created_at)
		});
	for (const u of people!.results as {
		handle: string;
		updated_at: number | null;
		created_at: number;
	}[])
		urls.push({ loc: `/@${u.handle}`, mod: day(u.updated_at ?? u.created_at) });
	for (const c of communities!.results as { slug: string; last_post_at: number | null }[])
		urls.push({ loc: `/c/${c.slug}`, mod: day(c.last_post_at) });
	for (const n of news!.results as { id: string; slug: string | null; published_at: number }[])
		urls.push({ loc: `/news/${n.id}/${n.slug || 'item'}`, mod: day(n.published_at) });

	const origin = env.PUBLIC_ORIGIN.replace(/\/$/, '');
	const body =
		'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
		urls
			.map(
				(u) =>
					`<url><loc>${xmlEscape(origin + u.loc)}</loc>${u.mod ? `<lastmod>${u.mod}</lastmod>` : ''}</url>`
			)
			.join('\n') +
		'\n</urlset>\n';
	const res = new Response(body, {
		headers: {
			'content-type': 'application/xml; charset=utf-8',
			'cache-control': 'public, max-age=3600'
		}
	});
	await cache?.put(key, res.clone());
	return res;
};
