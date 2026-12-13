// Last-minute add-ons (docs/last-minute-add-ons.md): global interests, "AI slop" marks, reposts
// and quote posts, private communities, comment media and GIFs, Build discovery, group chats
// and chat storage limits.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { apiClient, type Call } from '../helpers/api.ts';
import { createTestEnv, type TestEnv } from '../helpers/env.ts';
import { count, createUser, type Fixture } from '../helpers/fixtures.ts';
import { ulid } from '#lib/shared/ulid.ts';
import { AI_MARK_THRESHOLD } from '#lib/shared/ai-marks.ts';
import { INTEREST_TOPICS } from '#lib/shared/interests.ts';

let env: TestEnv;
let dispose: () => Promise<void>;
let call: Call;

beforeAll(async () => {
	({ env, dispose } = await createTestEnv());
	call = apiClient(env);
});
afterAll(() => dispose());

async function insertPost(
	e: TestEnv,
	author: Fixture,
	opts: { type?: string; flair?: string; body?: string; title?: string | null } = {}
) {
	const id = ulid();
	const now = Date.now();
	await e.DB.prepare(
		`INSERT INTO posts (id, author_id, type, title, body, body_masked, body_html, body_html_masked, flair, last_activity_at, created_at, slug)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'post')`
	)
		.bind(
			id,
			author.id,
			opts.type ?? 'post',
			opts.title ?? null,
			opts.body ?? 'Hello builders',
			opts.body ?? 'Hello builders',
			`<p>${opts.body ?? 'Hello builders'}</p>`,
			`<p>${opts.body ?? 'Hello builders'}</p>`,
			opts.flair ?? 'show_and_tell',
			now,
			now
		)
		.run();
	return id;
}

describe('global interests', () => {
	it('offers a broad global list and keeps between 3 and 20', async () => {
		expect(INTEREST_TOPICS.length).toBeGreaterThanOrEqual(40);
		const me = await createUser(env);
		const list = await call('GET', '/me/interests', { cookie: me.cookie });
		const data = await list.data();
		expect(data.topics.map((t: { id: string }) => t.id)).toContain('climate_tech');
		expect(data.groups.length).toBe(4);
		const pick = ['climate_tech', 'robotics', 'fintech', 'quantum'];
		const ok = await call('PUT', '/me/interests', { cookie: me.cookie, body: { interests: pick } });
		expect(ok.status).toBe(200);
		expect(await count(env, 'interests', 'user_id = ?', me.id)).toBe(4);
		const tooMany = INTEREST_TOPICS.slice(0, 21).map((t) => t.id);
		const res = await call('PUT', '/me/interests', {
			cookie: me.cookie,
			body: { interests: tooMany }
		});
		expect((await res.data()).error.code).toBe('interests_max');
		const bad = await call('PUT', '/me/interests', {
			cookie: me.cookie,
			body: { interests: ['ai', 'web', 'made_up'] }
		});
		expect(bad.status).toBe(400);
	});
});

describe('AI slop marks', () => {
	it('shows the label only at the threshold, one mark per member, undoable', async () => {
		const author = await createUser(env);
		const postId = await insertPost(env, author);
		const markers = await Promise.all(
			Array.from({ length: AI_MARK_THRESHOLD }, () => createUser(env))
		);
		for (const [i, m] of markers.entries()) {
			const res = await call('PUT', `/posts/${postId}/ai-mark`, {
				cookie: m.cookie,
				body: { on: true }
			});
			expect(res.status).toBe(200);
			const data = await res.data();
			expect(data.label).toBe(i === AI_MARK_THRESHOLD - 1 ? 'ai_slop' : null);
		}
		// Repeats don't double count; undoing drops below the threshold again.
		await call('PUT', `/posts/${postId}/ai-mark`, {
			cookie: markers[0]!.cookie,
			body: { on: true }
		});
		const row = await env.DB.prepare('SELECT ai_marks FROM posts WHERE id = ?')
			.bind(postId)
			.first<{ ai_marks: number }>();
		expect(row!.ai_marks).toBe(AI_MARK_THRESHOLD);
		const undo = await call('PUT', `/posts/${postId}/ai-mark`, {
			cookie: markers[0]!.cookie,
			body: { on: false }
		});
		expect((await undo.data()).label).toBeNull();
		// The post page carries the viewer's mark and the label.
		await call('PUT', `/posts/${postId}/ai-mark`, {
			cookie: markers[0]!.cookie,
			body: { on: true }
		});
		const page = await call('GET', `/posts/${postId}`, { cookie: markers[0]!.cookie });
		const post = (await page.data()).post;
		expect(post.aiMark).toBe('ai_slop');
		expect(post.myAiMark).toBe(true);
		expect(post.aiMarkKind).toBe('ai_slop');
	});

	it('uses the gentler label for under-18 authors', async () => {
		const teen = await createUser(env, { ageBand: '14-17' });
		const postId = await insertPost(env, teen);
		let last: unknown = null;
		for (let i = 0; i < AI_MARK_THRESHOLD; i++) {
			const m = await createUser(env);
			last = (
				await (
					await call('PUT', `/posts/${postId}/ai-mark`, { cookie: m.cookie, body: { on: true } })
				).data()
			).label;
		}
		expect(last).toBe('ai_needs_work');
		const viewer = await createUser(env);
		const page = await (await call('GET', `/posts/${postId}`, { cookie: viewer.cookie })).data();
		expect(page.post.aiMarkKind).toBe('ai_needs_work');
	});

	it('refuses own posts and accounts in their first week', async () => {
		const author = await createUser(env);
		const postId = await insertPost(env, author);
		const own = await call('PUT', `/posts/${postId}/ai-mark`, {
			cookie: author.cookie,
			body: { on: true }
		});
		expect((await own.data()).error.code).toBe('ai_mark_own');
		const fresh = await createUser(env, { createdAt: Date.now() - 86_400_000 });
		const res = await call('PUT', `/posts/${postId}/ai-mark`, {
			cookie: fresh.cookie,
			body: { on: true }
		});
		expect((await res.data()).error.code).toBe('ai_mark_new');
	});
});

describe('reposts and quote posts', () => {
	it('reposts once into followers’ Following feed, never Latest, and can be undone', async () => {
		const author = await createUser(env);
		const fan = await createUser(env);
		const follower = await createUser(env);
		const postId = await insertPost(env, author, { body: 'Original post about shipping' });
		await env.DB.prepare(
			"INSERT INTO follows (follower_id, followee_type, followee_id) VALUES (?, 'user', ?)"
		)
			.bind(follower.id, fan.id)
			.run();
		const res = await call('PUT', '/reposts', {
			cookie: fan.cookie,
			body: { kind: 'post', id: postId, on: true }
		});
		expect(await res.data()).toEqual({ reposted: true, count: 1 });
		// A repeat is a no-op.
		const again = await call('PUT', '/reposts', {
			cookie: fan.cookie,
			body: { kind: 'post', id: postId, on: true }
		});
		expect((await again.data()).count).toBe(1);
		const following = await (
			await call('GET', '/feed?tab=following', { cookie: follower.cookie })
		).data();
		const card = following.items.find((i: { id: string }) => i.id === postId);
		expect(card.repostedBy.handle).toBe(fan.handle);
		expect(card.excerpt).toContain('Original post');
		const latest = await (
			await call('GET', '/feed?tab=latest', { cookie: follower.cookie })
		).data();
		expect(latest.items.filter((i: { repostedBy?: unknown }) => i.repostedBy).length).toBe(0);
		expect(await count(env, 'notifications', "user_id = ? AND type = 'repost'", author.id)).toBe(1);
		const undo = await call('PUT', '/reposts', {
			cookie: fan.cookie,
			body: { kind: 'post', id: postId, on: false }
		});
		expect(await undo.data()).toEqual({ reposted: false, count: 0 });
		const own = await call('PUT', '/reposts', {
			cookie: author.cookie,
			body: { kind: 'post', id: postId, on: true }
		});
		expect((await own.data()).error.code).toBe('repost_own');
	});

	it('quote posts embed the quoted post and count as a repost', async () => {
		const author = await createUser(env);
		const quoter = await createUser(env);
		const postId = await insertPost(env, author, { body: 'Thing worth quoting' });
		const res = await call('POST', '/posts', {
			cookie: quoter.cookie,
			body: {
				type: 'post',
				flair: 'discussion',
				body: 'This is a great point about shipping small.',
				quoteOf: postId,
				contentAck: true
			}
		});
		expect(res.status).toBe(201);
		const row = await env.DB.prepare('SELECT repost_count FROM posts WHERE id = ?')
			.bind(postId)
			.first<{ repost_count: number }>();
		expect(row!.repost_count).toBe(1);
		const latest = await (await call('GET', '/feed?tab=latest', { cookie: quoter.cookie })).data();
		const card = latest.items.find(
			(i: { quote?: { url: string } }) => i.quote && i.quote.url.includes(postId)
		);
		expect(card.quote.excerpt).toContain('Thing worth quoting');
		expect(card.quote.gone).toBe(false);
	});

	it('reposts news items', async () => {
		const fan = await createUser(env);
		const src = await env.DB.prepare('SELECT id FROM news_sources LIMIT 1').first<{ id: string }>();
		const newsId = ulid();
		await env.DB.prepare(
			`INSERT INTO news_items (id, source_id, url, url_hash, title, published_at)
			 VALUES (?, ?, 'https://example.com/a', ?, 'A news item', ?)`
		)
			.bind(newsId, src!.id, newsId, Date.now())
			.run();
		const res = await call('PUT', '/reposts', {
			cookie: fan.cookie,
			body: { kind: 'news', id: newsId, on: true }
		});
		expect(await res.data()).toEqual({ reposted: true, count: 1 });
	});
});

describe('private communities', () => {
	async function makeCommunity(owner: Fixture, visibility: 'public' | 'private') {
		const id = ulid();
		const slug = 'pc' + id.slice(-8).toLowerCase();
		const now = Date.now();
		await env.DB.batch([
			env.DB.prepare(
				`INSERT INTO communities (id, slug, name, one_liner, category, owner_id, member_count, created_at, visibility)
				 VALUES (?, ?, ?, 'Testing', 'programming', ?, 1, ?, ?)`
			).bind(id, slug, 'Club ' + slug, owner.id, now, visibility),
			env.DB.prepare(
				'INSERT INTO community_mods (community_id, user_id, is_owner, created_at) VALUES (?, ?, 1, ?)'
			).bind(id, owner.id, now),
			env.DB.prepare(
				'INSERT INTO community_members (community_id, user_id, created_at) VALUES (?, ?, ?)'
			).bind(id, owner.id, now)
		]);
		return { id, slug };
	}

	it('hides from the directory and outsiders, and joins only by invite', async () => {
		const owner = await createUser(env);
		const outsider = await createUser(env);
		const c = await makeCommunity(owner, 'private');
		const dir = await (
			await call('GET', '/communities?sort=newest', { cookie: outsider.cookie })
		).data();
		expect(dir.items.some((i: { slug: string }) => i.slug === c.slug)).toBe(false);
		expect((await call('GET', `/communities/${c.slug}`, { cookie: outsider.cookie })).status).toBe(
			404
		);
		const join = await call('POST', `/communities/${c.slug}/join`, {
			cookie: outsider.cookie,
			body: {}
		});
		expect((await join.data()).error.code).toBe('invite_only');
		// Only mods make invites.
		expect(
			(await call('POST', `/communities/${c.slug}/invites`, { cookie: outsider.cookie, body: {} }))
				.status
		).toBe(403);
		const inv = await (
			await call('POST', `/communities/${c.slug}/invites`, { cookie: owner.cookie, body: {} })
		).data();
		const token = inv.url.split('/').pop();
		const preview = await (await call('GET', `/community-invites/${token}`)).data();
		expect(preview.community.private).toBe(true);
		const accepted = await call('POST', `/community-invites/${token}/accept`, {
			cookie: outsider.cookie,
			body: {}
		});
		expect(accepted.status).toBe(200);
		expect((await call('GET', `/communities/${c.slug}`, { cookie: outsider.cookie })).status).toBe(
			200
		);
		// Revoked links stop working.
		await call('DELETE', `/communities/${c.slug}/invites`, { cookie: owner.cookie });
		const late = await createUser(env);
		const res = await call('POST', `/community-invites/${token}/accept`, {
			cookie: late.cookie,
			body: {}
		});
		expect(res.status).toBe(410);
	});

	it('keeps private posts out of main feeds and away from non-members', async () => {
		const owner = await createUser(env);
		const outsider = await createUser(env);
		const c = await makeCommunity(owner, 'private');
		const res = await call('POST', '/posts', {
			cookie: owner.cookie,
			body: {
				type: 'post',
				flair: 'discussion',
				body: 'Members-only update for the club.',
				communityId: c.id,
				alsoMain: true,
				contentAck: true
			}
		});
		expect(res.status).toBe(201);
		const { id } = await res.data();
		const row = await env.DB.prepare('SELECT also_main FROM posts WHERE id = ?')
			.bind(id)
			.first<{ also_main: number }>();
		expect(row!.also_main).toBe(0);
		expect((await call('GET', `/posts/${id}`, { cookie: outsider.cookie })).status).toBe(404);
		expect((await call('GET', `/posts/${id}`, { cookie: owner.cookie })).status).toBe(200);
		const comment = await call('POST', `/posts/${id}/comments`, {
			cookie: outsider.cookie,
			body: { body: 'Let me in', contentAck: true }
		});
		expect(comment.status).toBe(404);
		const quote = await call('PUT', '/reposts', {
			cookie: outsider.cookie,
			body: { kind: 'post', id, on: true }
		});
		expect(quote.status).toBe(403);
	});

	it('lets only the owner switch visibility', async () => {
		const owner = await createUser(env);
		const mod = await createUser(env);
		const c = await makeCommunity(owner, 'public');
		await env.DB.prepare(
			'INSERT INTO community_mods (community_id, user_id, is_owner, created_at) VALUES (?, ?, 0, ?)'
		)
			.bind(c.id, mod.id, Date.now())
			.run();
		const byMod = await call('PUT', `/communities/${c.slug}/visibility`, {
			cookie: mod.cookie,
			body: { visibility: 'private' }
		});
		expect(byMod.status).toBe(403);
		const byOwner = await call('PUT', `/communities/${c.slug}/visibility`, {
			cookie: owner.cookie,
			body: { visibility: 'private' }
		});
		expect(await byOwner.data()).toEqual({ visibility: 'private' });
	});
});
