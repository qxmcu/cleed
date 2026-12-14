// Member-level community blocks, RSS feeds (communities, profiles, news) and the Active and
// Controversial community sorts.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { apiClient, type Call } from '../helpers/api.ts';
import { createTestEnv, settle, type TestEnv } from '../helpers/env.ts';
import { createUser, type Fixture } from '../helpers/fixtures.ts';
import { ulid } from '#lib/shared/ulid.ts';
import { controversyScore } from '#lib/shared/hot.ts';
import { recomputeHotScores } from '#lib/server/content/hot-scores.ts';
import { communityChannel, newsChannel, profileChannel, rssDocument } from '#lib/server/rss.ts';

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

async function communityId(slug: string) {
	return (await env.DB.prepare('SELECT id FROM communities WHERE slug = ?')
		.bind(slug)
		.first<{ id: string }>())!.id;
}

let n = 0;
async function post(
	over: {
		community?: string | null;
		title?: string;
		mature?: boolean;
		createdAt?: number;
		activity?: number;
		controversy?: number;
		by?: Fixture;
	} = {}
) {
	n += 1;
	const at = over.createdAt ?? Date.now() - n * 1000;
	const id = ulid(at);
	await env.DB.prepare(
		`INSERT INTO posts (id, author_id, type, title, body, body_masked, body_html, body_html_masked, flair,
		                    community_id, is_mature, last_activity_at, created_at, controversy, slug)
		 VALUES (?, ?, 'discussion', ?, 'Body text', 'Body text', '<p>Body text</p>', '<p>Body text</p>',
		         'discussion', ?, ?, ?, ?, ?, 'a-post')`
	)
		.bind(
			id,
			(over.by ?? author).id,
			over.title ?? `Post ${n}`,
			over.community ?? null,
			over.mature ? 1 : 0,
			over.activity ?? at,
			at,
			over.controversy ?? 0
		)
		.run();
	return id;
}

describe('community sorts', () => {
	it('controversy is high for many evenly split votes and 0 for one-sided ones', () => {
		expect(controversyScore(10, 0)).toBe(0);
		expect(controversyScore(0, 4)).toBe(0);
		expect(controversyScore(5, 5)).toBe(10);
		expect(controversyScore(10, 10)).toBeGreaterThan(controversyScore(18, 2));
	});

	it('Active orders by latest activity and Controversial by controversy', async () => {
		const cid = await communityId('design');
		const now = Date.now();
		const old = await post({
			community: cid,
			createdAt: now - 5000,
			activity: now,
			controversy: 1
		});
		const fresh = await post({ community: cid, createdAt: now - 1000, activity: now - 1000 });
		const split = await post({ community: cid, createdAt: now - 3000, controversy: 9 });
		const active = await (await api('GET', '/communities/design/posts?sort=active')).data();
		expect(active.items[0].id).toBe(old);
		const contro = await (await api('GET', '/communities/design/posts?sort=controversial')).data();
		expect(contro.items.slice(0, 2).map((p: { id: string }) => p.id)).toEqual([split, old]);
		const newest = await (await api('GET', '/communities/design/posts?sort=new')).data();
		expect(newest.items[0].id).toBe(fresh);
		expect((await api('GET', '/communities/design/posts?sort=rising')).status).toBe(400);
	});

	it('the hourly job writes the controversy score from up and down votes', async () => {
		const id = await post({});
		const voters = await Promise.all([1, 2, 3, 4].map(() => createUser(env)));
		for (const [i, v] of voters.entries())
			await env.DB.prepare(
				`INSERT INTO votes (user_id, target_type, target_id, target_author_id, value, weight)
				 VALUES (?, 'post', ?, ?, ?, 1)`
			)
				.bind(v.id, id, author.id, i < 2 ? 1 : -1)
				.run();
		await recomputeHotScores(env);
		const row = await env.DB.prepare('SELECT controversy FROM posts WHERE id = ?')
			.bind(id)
			.first<{ controversy: number }>();
		expect(row?.controversy).toBe(4);
	});
});

describe('blocking a community', () => {
	it('hides its posts from feeds and search, lists it in privacy settings, and join lifts it', async () => {
		const viewer = await createUser(env);
		const cid = await communityId('memes');
		const id = await post({ community: cid, title: 'Quokkablocked meme' });
		const seen = async () =>
			(await (await api('GET', '/feed?tab=latest', { cookie: viewer.cookie })).data()).items.some(
				(p: { id: string }) => p.id === id
			);
		const found = async () =>
			(
				await (
					await api('GET', '/search?type=posts&q=quokkablocked', { cookie: viewer.cookie })
				).data()
			).posts.length;
		expect(await seen()).toBe(true);
		expect(await found()).toBe(1);

		await api('POST', '/communities/memes/join', {
			cookie: viewer.cookie,
			body: { acceptRules: true }
		});
		const blocked = await api('PUT', '/communities/memes/block', { cookie: viewer.cookie });
		expect(blocked.status).toBe(200);
		expect(await seen()).toBe(false);
		expect(await found()).toBe(0);
		const page = await (await api('GET', '/communities/memes', { cookie: viewer.cookie })).data();
		expect(page.blocked).toBe(true);
		expect(page.membership).toBeNull();

		await api('DELETE', '/communities/memes/block', { cookie: viewer.cookie });
		expect(await seen()).toBe(true);
		await api('PUT', '/communities/memes/block', { cookie: viewer.cookie });
		await api('POST', '/communities/memes/join', {
			cookie: viewer.cookie,
			body: { acceptRules: true }
		});
		const after = await (await api('GET', '/communities/memes', { cookie: viewer.cookie })).data();
		expect(after.blocked).toBe(false);
	});

	it('a mod cannot block their own community, and signed-out visitors cannot block', async () => {
		const mod = await createUser(env);
		const cid = await communityId('careers');
		await env.DB.prepare('INSERT INTO community_mods (community_id, user_id) VALUES (?, ?)')
			.bind(cid, mod.id)
			.run();
		const res = await api('PUT', '/communities/careers/block', { cookie: mod.cookie });
		expect(res.status).toBe(409);
		expect((await api('PUT', '/communities/careers/block')).status).toBe(401);
	});
});

describe('RSS feeds', () => {
	it('a community feed has its public posts and leaves out Mature ones', async () => {
		const cid = await communityId('opensource');
		await post({ community: cid, title: 'Release <notes> & more' });
		await post({ community: cid, title: 'Mature thing', mature: true });
		const ch = await communityChannel(env.DB, 'opensource');
		expect(ch?.items.map((i) => i.title)).toEqual(['Release <notes> & more']);
		const xml = rssDocument('https://cleed.fyi', '/c/opensource/rss.xml', ch!);
		expect(xml).toContain('<title>Release &lt;notes&gt; &amp; more</title>');
		expect(xml).toContain('<link>https://cleed.fyi/c/opensource</link>');
		expect(xml).toContain('rel="self"');
	});

	it('private communities, under-18 profiles and opted-out profiles have no feed', async () => {
		const cid = await communityId('ai');
		await env.DB.prepare("UPDATE communities SET visibility = 'private' WHERE id = ?")
			.bind(cid)
			.run();
		expect(await communityChannel(env.DB, 'ai')).toBeNull();
		await env.DB.prepare("UPDATE communities SET visibility = 'public' WHERE id = ?")
			.bind(cid)
			.run();
		const teen = await createUser(env, { ageBand: '14-17' });
		expect(await profileChannel(env.DB, teen.handle)).toBeNull();
		const hidden = await createUser(env, { prefs: { searchIndex: false } });
		expect(await profileChannel(env.DB, hidden.handle)).toBeNull();
	});

	it('a profile feed lists the member’s own original public posts', async () => {
		const writer = await createUser(env);
		await post({ by: writer, title: 'My devlog' });
		const ch = await profileChannel(env.DB, writer.handle);
		expect(ch?.path).toBe(`/@${writer.handle}`);
		expect(ch?.items.map((i) => i.title)).toEqual(['My devlog']);
	});

	it('the news feed builds even when there is no news yet', async () => {
		const ch = await newsChannel(env.DB);
		expect(ch.path).toBe('/news');
		expect(Array.isArray(ch.items)).toBe(true);
	});
});
