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
	it('counts one mark per member, undoable; the label waits for a moderator', async () => {
		const author = await createUser(env);
		const postId = await insertPost(env, author);
		const markers = await Promise.all(
			Array.from({ length: AI_MARK_THRESHOLD }, () => createUser(env))
		);
		for (const m of markers) {
			const res = await call('PUT', `/posts/${postId}/ai-mark`, {
				cookie: m.cookie,
				body: { on: true }
			});
			expect(res.status).toBe(200);
			const data = await res.data();
			// Markers see what the public sees: nothing until a moderator confirms the label.
			expect(data.label).toBeNull();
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
		// The post page carries the viewer's mark; the label stays hidden from the public.
		await call('PUT', `/posts/${postId}/ai-mark`, {
			cookie: markers[0]!.cookie,
			body: { on: true }
		});
		const page = await call('GET', `/posts/${postId}`, { cookie: markers[0]!.cookie });
		const post = (await page.data()).post;
		expect(post.aiMark).toBeNull();
		expect(post.myAiMark).toBe(true);
		expect(post.aiMarkKind).toBe('ai_slop');
	});

	async function markedPost(authorAge: '18+' | '14-17' = '18+', communityId?: string) {
		const author = await createUser(env, { ageBand: authorAge });
		const postId = await insertPost(env, author);
		if (communityId)
			await env.DB.prepare('UPDATE posts SET community_id = ? WHERE id = ?')
				.bind(communityId, postId)
				.run();
		await env.DB.prepare('UPDATE posts SET ai_marks = ? WHERE id = ?')
			.bind(AI_MARK_THRESHOLD, postId)
			.run();
		return { author, postId };
	}
	const view = async (postId: string, cookie?: string) =>
		(await (await call('GET', `/posts/${postId}`, cookie ? { cookie } : {})).data()).post;

	it('at the threshold, only the author and moderators see the label until a mod confirms', async () => {
		const { author, postId } = await markedPost();
		const admin = await createUser(env, { role: 'admin' });
		const member = await createUser(env);
		expect(await view(postId, author.cookie)).toMatchObject({
			aiMark: 'ai_slop',
			aiMarkPending: true,
			canReviewAiMark: false
		});
		expect(await view(postId, admin.cookie)).toMatchObject({
			aiMark: 'ai_slop',
			aiMarkPending: true,
			canReviewAiMark: true
		});
		expect(await view(postId, member.cookie)).toMatchObject({ aiMark: null, aiMarkPending: false });
		expect((await view(postId)).aiMark).toBeNull();
		// Members (and the author) can't review it.
		for (const who of [member, author]) {
			const res = await call('POST', `/posts/${postId}/ai-mark/review`, {
				cookie: who.cookie,
				body: { decision: 'confirm' }
			});
			expect(res.status).toBe(403);
		}
		const ok = await call('POST', `/posts/${postId}/ai-mark/review`, {
			cookie: admin.cookie,
			body: { decision: 'confirm' }
		});
		expect((await ok.data()).state).toBe('confirmed');
		expect(await view(postId, member.cookie)).toMatchObject({
			aiMark: 'ai_slop',
			aiMarkPending: false
		});
		expect((await view(postId)).aiMark).toBe('ai_slop');
	});

	it('a dismissed label shows to nobody', async () => {
		const { author, postId } = await markedPost();
		const admin = await createUser(env, { role: 'admin' });
		await call('POST', `/posts/${postId}/ai-mark/review`, {
			cookie: admin.cookie,
			body: { decision: 'dismiss' }
		});
		expect((await view(postId, author.cookie)).aiMark).toBeNull();
		expect((await view(postId)).aiMark).toBeNull();
	});

	it('community mods review labels in their own community only', async () => {
		const owner = await createUser(env);
		const make = async (slug: string) => {
			const id = ulid();
			await env.DB.batch([
				env.DB.prepare(
					"INSERT INTO communities (id, slug, name, description, owner_id) VALUES (?, ?, ?, 'd', ?)"
				).bind(id, slug, slug, owner.id),
				env.DB.prepare(
					'INSERT INTO community_mods (community_id, user_id, is_owner) VALUES (?, ?, 1)'
				).bind(id, owner.id)
			]);
			return id;
		};
		const mine = await make('aimods' + ulid().slice(-6).toLowerCase());
		const other = await make('aiother' + ulid().slice(-6).toLowerCase());
		const mod = await createUser(env);
		await env.DB.prepare(
			'INSERT INTO community_mods (community_id, user_id, is_owner) VALUES (?, ?, 0)'
		)
			.bind(mine, mod.id)
			.run();
		const inMine = await markedPost('18+', mine);
		const inOther = await markedPost('18+', other);
		expect((await view(inMine.postId, mod.cookie)).canReviewAiMark).toBe(true);
		expect((await view(inOther.postId, mod.cookie)).canReviewAiMark).toBe(false);
		const refused = await call('POST', `/posts/${inOther.postId}/ai-mark/review`, {
			cookie: mod.cookie,
			body: { decision: 'confirm' }
		});
		expect(refused.status).toBe(403);
		const ok = await call('POST', `/posts/${inMine.postId}/ai-mark/review`, {
			cookie: mod.cookie,
			body: { decision: 'confirm' }
		});
		expect(ok.status).toBe(200);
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
		expect(last).toBeNull();
		const viewer = await createUser(env);
		const page = await (await call('GET', `/posts/${postId}`, { cookie: viewer.cookie })).data();
		expect(page.post.aiMarkKind).toBe('ai_needs_work');
		const own = await (await call('GET', `/posts/${postId}`, { cookie: teen.cookie })).data();
		expect(own.post).toMatchObject({ aiMark: 'ai_needs_work', aiMarkPending: true });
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
			).bind(id, owner.id, now),
			env.DB.prepare(
				`INSERT INTO community_flairs (id, community_id, kind, name) VALUES (?, ?, 'post', 'General'), (?, ?, 'post', 'Other')`
			).bind(id + 'f1', id, id + 'f2', id)
		]);
		return { id, slug, flair: id + 'f1' };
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
				communityFlairId: c.flair,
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

describe('build discovery', () => {
	async function insertBuild(author: Fixture, name = 'Robo arm') {
		const id = await insertPost(env, author, { type: 'build', title: name });
		await env.DB.prepare(
			`INSERT INTO builds (post_id, name, one_liner, links) VALUES (?, ?, 'A tiny robot arm', ?)`
		)
			.bind(id, name, JSON.stringify({ repo: 'https://github.com/x/robo' }))
			.run();
		return id;
	}
	const old = () => createUser(env, { createdAt: Date.now() - 30 * 86_400_000 });

	it('lists only the builder’s own builds, with https links and limits', async () => {
		const maker = await old();
		const other = await old();
		const build = await insertBuild(maker);
		const list = (who: Fixture, body: Record<string, unknown>) =>
			call('POST', '/discover', { cookie: who.cookie, body: { postId: build, ...body } });
		expect((await list(other, { tagline: 'mine' })).status).toBe(403);
		expect((await (await list(maker, { tagline: '' })).data()).error.code).toBe('tagline_required');
		expect(
			(await (await list(maker, { tagline: 'Hi', repoUrl: 'http://x.test' })).data()).error.code
		).toBe('discover_link');
		expect((await (await list(maker, { tagline: 'x'.repeat(81) })).data()).error.code).toBe(
			'tagline_too_long'
		);
		const ok = await list(maker, {
			tagline: 'Arms for everyone',
			description: 'Built in a weekend.',
			repoUrl: 'https://github.com/x/robo'
		});
		expect(ok.status).toBe(201);
		const page = await (await call('GET', '/discover?period=today', {})).data();
		expect(page.items[0]).toMatchObject({
			id: build,
			rank: 1,
			name: 'Robo arm',
			tagline: 'Arms for everyone',
			repoUrl: 'https://github.com/x/robo',
			upvotes: 0
		});
		// Editing keeps the listing (no new daily slot used).
		expect((await list(maker, { tagline: 'Arms, now cheaper' })).status).toBe(201);
		expect(await count(env, 'discover_listings', 'post_id = ?', build)).toBe(1);
	});

	it('caps new listings at 3 a day', async () => {
		const maker = await old();
		for (let i = 0; i < 3; i++) {
			const b = await insertBuild(maker, 'B' + i);
			expect(
				(
					await call('POST', '/discover', {
						cookie: maker.cookie,
						body: { postId: b, tagline: 't' }
					})
				).status
			).toBe(201);
		}
		const fourth = await insertBuild(maker, 'B4');
		const res = await call('POST', '/discover', {
			cookie: maker.cookie,
			body: { postId: fourth, tagline: 't' }
		});
		expect((await res.data()).error.code).toBe('discover_daily');
	});

	it('upvotes: one per member, not own, not brand-new accounts; ranks by upvotes', async () => {
		const a = await old();
		const b = await old();
		const voter = await old();
		const fresh = await createUser(env, { createdAt: Date.now() });
		const first = await insertBuild(a, 'First');
		const second = await insertBuild(b, 'Second');
		for (const [who, id] of [
			[a, first],
			[b, second]
		] as const)
			await call('POST', '/discover', { cookie: who.cookie, body: { postId: id, tagline: 't' } });
		const vote = (who: Fixture, id: string, on = true) =>
			call('PUT', `/discover/${id}/upvote`, { cookie: who.cookie, body: { on } });
		expect((await (await vote(a, first)).data()).error.code).toBe('discover_own');
		expect((await (await vote(fresh, second)).data()).error.code).toBe('discover_new');
		expect(await (await vote(voter, second)).data()).toEqual({ upvoted: true, upvotes: 1 });
		expect(await (await vote(voter, second)).data()).toEqual({ upvoted: true, upvotes: 1 });
		await vote(a, second);
		const all = await (await call('GET', '/discover?period=all', { cookie: voter.cookie })).data();
		const ids = all.items.map((i: { id: string }) => i.id);
		expect(ids.indexOf(second)).toBeLessThan(ids.indexOf(first));
		expect(all.items.find((i: { id: string }) => i.id === second)).toMatchObject({
			upvotes: 2,
			upvoted: true
		});
		expect(await (await vote(voter, second, false)).data()).toEqual({
			upvoted: false,
			upvotes: 1
		});
	});

	it('private-community builds can’t be listed; the builder can unlist', async () => {
		const maker = await old();
		const build = await insertBuild(maker);
		const cid = ulid();
		await env.DB.prepare(
			`INSERT INTO communities (id, slug, name, owner_id, visibility) VALUES (?, ?, 'Hidden', ?, 'private')`
		)
			.bind(cid, 'hid' + cid.slice(-6).toLowerCase(), maker.id)
			.run();
		await env.DB.prepare('UPDATE posts SET community_id = ? WHERE id = ?').bind(cid, build).run();
		const res = await call('POST', '/discover', {
			cookie: maker.cookie,
			body: { postId: build, tagline: 't' }
		});
		expect((await res.data()).error.code).toBe('discover_private');

		const open = await insertBuild(maker, 'Open');
		await call('POST', '/discover', { cookie: maker.cookie, body: { postId: open, tagline: 't' } });
		expect((await call('DELETE', `/discover/${open}`, { cookie: maker.cookie })).status).toBe(200);
		expect(await count(env, 'discover_listings', 'post_id = ?', open)).toBe(0);
	});
});

describe('Show GIFs only after a tap', () => {
	it('saves the setting for any member and rejects non-booleans', async () => {
		const teen = await createUser(env, { ageBand: '14-17' });
		const off = await call('PATCH', '/me/prefs', {
			cookie: teen.cookie,
			body: { gifsOnTap: false }
		});
		expect((await off.data()).prefs.gifsOnTap).toBe(false);
		const bad = await call('PATCH', '/me/prefs', { cookie: teen.cookie, body: { gifsOnTap: 'x' } });
		expect(bad.status).toBe(400);
	});
});
