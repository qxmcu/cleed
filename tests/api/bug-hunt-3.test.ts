// Bug-hunt batch 3 (docs/reviews/bug-hunt-2026-12-14.md, section 5): posts, feeds, comments,
// communities, builds, search and profiles.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { apiClient, type Call } from '../helpers/api.ts';
import { createTestEnv, settle, type TestEnv } from '../helpers/env.ts';
import { createUser, type Fixture } from '../helpers/fixtures.ts';
import { ulid } from '#lib/shared/ulid.ts';
import { decodeEntities, meta } from '#lib/server/content/unfurl.ts';
import { excerptOf, profileBuilds, profilePosts } from '#lib/server/content/profile.ts';
import { newsItem } from '#lib/server/news/feed.ts';
import { countNewer, parseFeedQuery } from '#lib/server/content/feed.ts';
import { castVote } from '#lib/server/content/votes.ts';
import { asActor } from '#lib/server/permissions.ts';
import { userById } from '#lib/server/auth/session.ts';
import { Db } from '#lib/server/db.ts';

let env: TestEnv;
let dispose: () => Promise<void>;
let api: Call;
let author: Fixture;

beforeAll(async () => {
	({ env, dispose } = await createTestEnv());
	api = apiClient(env);
	author = await createUser(env);
});
afterAll(async () => {
	await settle(env);
	await dispose?.();
});

const communityId = async (slug: string) =>
	(await env.DB.prepare('SELECT id FROM communities WHERE slug = ?')
		.bind(slug)
		.first<{ id: string }>())!.id;

let n = 0;
async function post(
	over: {
		by?: Fixture;
		type?: 'post' | 'discussion' | 'build';
		title?: string;
		community?: string | null;
		mature?: boolean;
		hidden?: boolean;
		news?: string | null;
		repost?: boolean;
		quoteOf?: string | null;
		status?: string;
		flair?: string;
		stack?: string[];
		pinned?: boolean;
		createdAt?: number;
	} = {}
) {
	n += 1;
	const at = over.createdAt ?? Date.now() - n * 1000;
	const id = ulid(at);
	const type = over.type ?? 'discussion';
	await env.DB.prepare(
		`INSERT INTO posts (id, author_id, type, title, body, body_masked, body_html, body_html_masked, flair,
		                    community_id, is_mature, community_hidden, news_item_id, repost, quote_of, status,
		                    community_pinned, last_activity_at, created_at, slug)
		 VALUES (?, ?, ?, ?, 'Body', 'Body', '<p>Body</p>', '<p>Body</p>', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'a-post')`
	)
		.bind(
			id,
			(over.by ?? author).id,
			type,
			over.title ?? `Post ${n}`,
			over.flair ?? (type === 'build' ? 'show_and_tell' : 'discussion'),
			over.community ?? null,
			over.mature ? 1 : 0,
			over.hidden ? 1 : 0,
			over.news ?? null,
			over.repost ? 1 : 0,
			over.quoteOf ?? null,
			over.status ?? 'live',
			over.pinned ? 1 : 0,
			at,
			at
		)
		.run();
	if (type === 'build')
		await env.DB.prepare(
			`INSERT INTO builds (post_id, name, one_liner, build_status, links, stack, created_at)
			 VALUES (?, ?, 'A thing', 'wip', '[]', ?, ?)`
		)
			.bind(id, over.title ?? `Build ${n}`, JSON.stringify(over.stack ?? []), at)
			.run();
	return id;
}

describe('section 5 MEDIUM', () => {
	it('M3: only a top-level comment can be the top answer', async () => {
		const id = await post({ by: author });
		const root = ulid();
		const reply = ulid();
		await env.DB.batch([
			env.DB.prepare(
				"INSERT INTO comments (id, post_id, author_id, body, body_masked, body_html, body_html_masked, status, created_at) VALUES (?, ?, ?, 'a', 'a', 'a', 'a', 'live', ?)"
			).bind(root, id, author.id, Date.now()),
			env.DB.prepare(
				"INSERT INTO comments (id, post_id, author_id, parent_id, body, body_masked, body_html, body_html_masked, status, created_at) VALUES (?, ?, ?, ?, 'b', 'b', 'b', 'b', 'live', ?)"
			).bind(reply, id, author.id, root, Date.now())
		]);
		expect(
			(await api('PATCH', `/posts/${id}`, { cookie: author.cookie, body: { topAnswer: reply } }))
				.status
		).toBe(404);
		expect(
			(await api('PATCH', `/posts/${id}`, { cookie: author.cookie, body: { topAnswer: root } }))
				.status
		).toBe(200);
	});

	it('M4 and L10: blocking lowers follow counts, and a blocker can’t be followed', async () => {
		const a = await createUser(env);
		const b = await createUser(env);
		await api('POST', '/follow', { cookie: a.cookie, body: { type: 'user', id: b.id } });
		await api('POST', '/follow', { cookie: b.cookie, body: { type: 'user', id: a.id } });
		await api('POST', `/block/${b.id}`, { cookie: a.cookie, body: {} });
		await settle(env);
		const counts = await env.DB.prepare(
			'SELECT id, follower_count, following_count FROM users WHERE id IN (?, ?)'
		)
			.bind(a.id, b.id)
			.all<{ id: string; follower_count: number; following_count: number }>();
		for (const r of counts.results) expect([r.follower_count, r.following_count]).toEqual([0, 0]);
		const res = await api('POST', '/follow', {
			cookie: b.cookie,
			body: { type: 'user', id: a.id }
		});
		expect(res.status).toBe(403);
	});

	it('M7: link previews keep apostrophes, decode numeric entities and long descriptions', () => {
		const html = `<meta property="og:title" content="John's blog: what&#8217;s new &#x2013; part 2">
			<meta name="description" content='Uses a > sign and ${'x'.repeat(450)}'>`;
		expect(meta(html, 'og:title')).toBe(
			'John’s blog: what’s new – part 2'.replace('’s blog', "'s blog")
		);
		const d = meta(html, 'description');
		expect(d?.startsWith('Uses a > sign')).toBe(true);
		expect(Array.from(d!).length).toBe(200);
		expect(decodeEntities('&amp;&#39;&bogus;')).toBe("&'&bogus;");
	});

	it('M8: news discussions leave out plain reposts and private-community posts', async () => {
		const newsId = ulid();
		await env.DB.prepare(
			`INSERT INTO news_items (id, source_id, url, url_hash, title, topics, published_at)
			 VALUES (?, 'hn', 'https://example.com/n', ?, 'News', '[]', ?)`
		)
			.bind(newsId, newsId, Date.now())
			.run();
		const real = await post({ news: newsId, title: 'Real discussion' });
		await post({ news: newsId, repost: true, title: null as unknown as string });
		const cid = await communityId('ai');
		await env.DB.prepare("UPDATE communities SET visibility = 'private' WHERE id = ?")
			.bind(cid)
			.run();
		await post({ news: newsId, community: cid, title: 'Secret' });
		const page = await newsItem(new Db(env.DB), null, newsId);
		expect(page?.discussions.map((d) => d.id)).toEqual([real]);
		await env.DB.prepare("UPDATE communities SET visibility = 'public' WHERE id = ?")
			.bind(cid)
			.run();
	});

	it('M9: teens don’t find Mature builds in search, and swears are masked for them', async () => {
		await post({ type: 'build', title: 'Zorbalix shit', mature: true });
		await post({ type: 'build', title: 'Zorbalix shitty tool' });
		const teen = await createUser(env, { ageBand: '14-17' });
		const res = await (
			await api('GET', '/search?type=builds&q=zorbalix', { cookie: teen.cookie })
		).data();
		expect(res.builds).toHaveLength(1);
		expect(res.builds[0].name).not.toContain('shit');
	});

	it('M10 and L12: profiles leave out private-community builds and hidden posts', async () => {
		const writer = await createUser(env);
		const cid = await communityId('design');
		await env.DB.prepare("UPDATE communities SET visibility = 'private' WHERE id = ?")
			.bind(cid)
			.run();
		await post({ by: writer, type: 'build', title: 'Private build', community: cid });
		await post({ by: writer, type: 'build', title: 'Public build' });
		const hidden = await post({
			by: writer,
			title: 'Hidden post',
			community: await communityId('memes'),
			hidden: true
		});
		// Hidden by the community's mods and not shared to the main feed: its page is a 404.
		await env.DB.prepare('UPDATE posts SET also_main = 0 WHERE id = ?').bind(hidden).run();
		await post({ by: writer, title: 'Shown post' });
		const db = new Db(env.DB);
		const u = { id: writer.id, handle: writer.handle, display_name: 'W' };
		const builds = await profileBuilds(db, null, u, 'newest', null);
		expect(builds.items.map((b) => b.name)).toEqual(['Public build']);
		const posts = await profilePosts(db, null, writer.id, null);
		expect(posts.items.map((p) => p.title)).toEqual(['Shown post']);
		await env.DB.prepare("UPDATE communities SET visibility = 'public' WHERE id = ?")
			.bind(cid)
			.run();
	});

	it('M15: /stack/:tag lists builds using a tool, kept in step with edits', async () => {
		const id = await post({ type: 'build', title: 'Stacked', stack: ['svelte', 'c++'] });
		const list = async (tag: string) =>
			(await (await api('GET', `/stack/${encodeURIComponent(tag)}`)).data()).items.map(
				(b: { id: string }) => b.id
			);
		expect(await list('svelte')).toContain(id);
		expect(await list('C++')).toContain(id);
		await env.DB.prepare('UPDATE builds SET stack = \'["rust"]\' WHERE post_id = ?').bind(id).run();
		expect(await list('svelte')).not.toContain(id);
		expect(await list('rust')).toContain(id);
		expect((await api('GET', '/stack/%3Cscript%3E')).status).toBe(404);
	});

	it('M18: a quote of a private-community post shows a stub to people outside it', async () => {
		const cid = await communityId('careers');
		await env.DB.prepare("UPDATE communities SET visibility = 'private' WHERE id = ?")
			.bind(cid)
			.run();
		const original = await post({ community: cid, title: 'Inside only' });
		const quote = await post({ quoteOf: original, title: 'Look at this' });
		const viewer = await createUser(env);
		const feed = await (await api('GET', '/feed?tab=latest', { cookie: viewer.cookie })).data();
		const card = feed.items.find((p: { id: string }) => p.id === quote);
		expect(card.quote.gone).toBe(true);
		await env.DB.prepare("UPDATE communities SET visibility = 'public' WHERE id = ?")
			.bind(cid)
			.run();
	});
});

describe('section 5 LOW', () => {
	it('L1: the new-posts count uses the feed’s flair filter', async () => {
		const since = Date.now() - 500;
		await post({ flair: 'ask', createdAt: Date.now() });
		const db = new Db(env.DB);
		const all = parseFeedQuery(new URL('https://x/?tab=latest'), null);
		const design = parseFeedQuery(new URL('https://x/?tab=latest&flair=design'), null);
		expect(await countNewer(db, null, all, since)).toBeGreaterThan(0);
		expect(await countNewer(db, null, design, since)).toBe(0);
	});

	it('L2: pinned community posts don’t come back on later pages', async () => {
		const cid = await communityId('builders');
		const pinned = await post({ community: cid, pinned: true, createdAt: Date.now() - 10 });
		for (let i = 0; i < 26; i++) await post({ community: cid });
		const first = await (await api('GET', '/communities/builders/posts?sort=new')).data();
		const second = await (
			await api(
				'GET',
				`/communities/builders/posts?sort=new&cursor=${encodeURIComponent(first.nextCursor)}`
			)
		).data();
		expect(first.pinned.map((p: { id: string }) => p.id)).toContain(pinned);
		expect(second.items.map((p: { id: string }) => p.id)).not.toContain(pinned);
	});

	it('L9 and L18: no votes on plain reposts, and a double vote doesn’t fail', async () => {
		const original = await post({ title: 'Original' });
		const repost = await post({ repost: true, quoteOf: original });
		const voter = await createUser(env);
		const res = await api('POST', `/posts/${repost}/vote`, {
			cookie: voter.cookie,
			body: { value: 1 }
		});
		expect(res.status).toBe(400);
		const me = await asActor(env, (await userById(new Db(env.DB), voter.id))!);
		const [x, y] = await Promise.all([
			castVote(env, me, { type: 'post', id: original }, 1, null),
			castVote(env, me, { type: 'post', id: original }, 1, null)
		]);
		expect(x.myVote).toBe(1);
		expect(y.myVote).toBe(1);
		const votes = await env.DB.prepare(
			"SELECT count(*) AS c FROM votes WHERE target_type = 'post' AND target_id = ?"
		)
			.bind(original)
			.first<{ c: number }>();
		expect(votes?.c).toBe(1);
	});

	it('L11: excerpts never split an emoji', () => {
		const text = 'a'.repeat(196) + '😀😀😀😀😀';
		const out = excerptOf(text, 200);
		expect(out.endsWith('😀…')).toBe(true);
		expect(out).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
	});
});
