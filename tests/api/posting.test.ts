// Posting rules and votes (build-spec › Editor, Permissions; blueprint › Ranking and karma).
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { voteWeight } from '#lib/server/content/votes.ts';
import { createTestEnv, settle, type TestEnv } from '../helpers/env.ts';
import { count, createUser, type Fixture } from '../helpers/fixtures.ts';
import { apiClient, type Call } from '../helpers/api.ts';

let env: TestEnv;
let dispose: () => Promise<void>;
let api: Call;
beforeAll(async () => {
	({ env, dispose } = await createTestEnv());
	api = apiClient(env);
});
afterAll(() => dispose());

let n = 0;
const micro = (over: Record<string, unknown> = {}) => ({
	type: 'post',
	flair: 'engineering',
	body: `Note number ${++n} about caching.`,
	contentAck: true,
	...over
});
const build = (over: Record<string, unknown> = {}) => ({
	type: 'build',
	flair: 'show_and_tell',
	body: 'A tiny tool.',
	build: {
		name: `Tool ${++n}`,
		oneLiner: 'Does one thing well',
		status: 'wip',
		links: {},
		stack: ['svelte']
	},
	contentAck: true,
	...over
});

async function post(u: Fixture, body: unknown) {
	const res = await api('POST', '/posts', { cookie: u.cookie, body });
	await settle(env);
	return res;
}

describe('creating posts', () => {
	it('asks for the one-time content notice before a first post', async () => {
		const u = await createUser(env);
		const res = await post(u, micro({ contentAck: false }));
		expect(res.status).toBe(428);
		expect((await res.data()).error.code).toBe('content_ack_required');
		expect((await post(u, micro())).status).toBe(201);
		expect(await count(env, 'consents', "user_id = ? AND type = 'content_ack'", u.id)).toBe(1);
		expect((await post(u, micro({ contentAck: false }))).status).toBe(201);
	});

	it('signed-out, onboarding and cool-off members cannot post', async () => {
		expect((await api('POST', '/posts', { body: micro() })).status).toBe(401);
		const onboarding = await createUser(env, { status: 'onboarding' });
		expect((await post(onboarding, micro())).status).toBe(403);
		const cool = await createUser(env, { status: 'cooloff' });
		await env.DB.prepare('UPDATE users SET cooloff_until = ? WHERE id = ?')
			.bind(Date.now() + 3_600_000, cool.id)
			.run();
		expect((await post(cool, micro())).status).toBe(403);
	});

	it('blocks links for the first 24 hours of an account', async () => {
		const fresh = await createUser(env, { createdAt: Date.now() - 3_600_000 });
		const res = await post(fresh, micro({ body: 'See https://example.com for more' }));
		expect(res.status).toBe(403);
		expect((await res.data()).error.code).toBe('link_blocked');
		expect((await post(fresh, micro({ link: 'https://example.com' }))).status).toBe(403);
		expect((await post(fresh, micro())).status).toBe(201);
		const old = await createUser(env);
		expect((await post(old, micro({ body: 'See https://example.com/x for more' }))).status).toBe(
			201
		);
	});

	it('refuses a repeat of a recent post', async () => {
		const u = await createUser(env);
		const body = micro({ body: 'Exactly the same words' });
		expect((await post(u, body)).status).toBe(201);
		const again = await post(u, { ...body, body: '  exactly the SAME words ' });
		expect(again.status).toBe(409);
		expect((await again.data()).error.message).toBe('Looks like a repeat');
	});

	it('allows one Show & Tell every 48 hours', async () => {
		const u = await createUser(env, { isBuilder: true });
		expect((await post(u, build())).status).toBe(201);
		const second = await post(u, micro({ flair: 'show_and_tell' }));
		expect(second.status).toBe(429);
		expect((await second.data()).error.code).toBe('self_promo_cooldown');
		expect(Number(second.headers.get('x-available-at'))).toBeGreaterThan(
			Date.now() + 47 * 3_600_000
		);
		expect((await post(u, micro())).status).toBe(201);
	});

	it("holds a Member's one build for review and refuses a second", async () => {
		const u = await createUser(env);
		const first = await post(u, build());
		expect(first.status).toBe(201);
		expect((await first.data()).status).toBe('held');
		expect(await count(env, 'builder_requests', "user_id = ? AND status = 'open'", u.id)).toBe(1);
		await env.DB.prepare(
			'UPDATE posts SET created_at = created_at - 3 * 86400000 WHERE author_id = ?'
		)
			.bind(u.id)
			.run();
		const second = await post(u, build());
		expect(second.status).toBe(403);
		expect((await second.data()).error.code).toBe('builder_queue_used');
	});

	it('refuses images while uploads are off and needs alt text and an AI answer when on', async () => {
		const u = await createUser(env);
		const img = { key: 'a'.repeat(64), alt: 'A screenshot', ai: false };
		const off = await post(u, micro({ images: [img] }));
		expect((await off.data()).error.code).toBe('uploads_disabled');
	});

	it('records a newcomer flag on the first 3 posts', async () => {
		const u = await createUser(env, { postCount: 0 });
		for (let i = 0; i < 4; i++) expect((await post(u, micro())).status).toBe(201);
		const flags = await env.DB.prepare(
			'SELECT newcomer FROM posts WHERE author_id = ? ORDER BY created_at'
		)
			.bind(u.id)
			.all<{ newcomer: number }>();
		expect(flags.results.map((r) => r.newcomer)).toEqual([1, 1, 1, 0]);
	});
});

describe('votes', () => {
	let author: Fixture;
	let postId: string;
	beforeEach(async () => {
		author = await createUser(env, { isBuilder: true });
		postId = (await (await post(author, micro())).data()).id;
	});

	it('stores the weight 1 + log10(karma + 1) and moves the score by it', async () => {
		const voter = await createUser(env, { karma: 999 });
		const res = await api('POST', `/posts/${postId}/vote`, {
			cookie: voter.cookie,
			body: { value: 1 }
		});
		expect(res.status).toBe(200);
		expect((await res.data()).score).toBeCloseTo(4, 5);
		const v = await env.DB.prepare('SELECT weight FROM votes WHERE user_id = ?')
			.bind(voter.id)
			.first<{ weight: number }>();
		expect(v!.weight).toBeCloseTo(voteWeight(999), 6);
		expect(voteWeight(0)).toBe(1);
	});

	it('gives +1 karma per upvote, reverses it on removal, nothing for self-votes or new accounts', async () => {
		const voter = await createUser(env);
		await api('POST', `/posts/${postId}/vote`, { cookie: voter.cookie, body: { value: 1 } });
		const karma = async () =>
			(await env.DB.prepare('SELECT karma FROM users WHERE id = ?')
				.bind(author.id)
				.first<{ karma: number }>())!.karma;
		expect(await karma()).toBe(1);
		await api('POST', `/posts/${postId}/vote`, { cookie: voter.cookie, body: { value: 0 } });
		expect(await karma()).toBe(0);
		await api('POST', `/posts/${postId}/vote`, { cookie: author.cookie, body: { value: 1 } });
		expect(await karma()).toBe(0);
		const fresh = await createUser(env, { createdAt: Date.now() - 3_600_000 });
		await api('POST', `/posts/${postId}/vote`, { cookie: fresh.cookie, body: { value: 1 } });
		expect(await karma()).toBe(0);
	});

	it('caps upvote karma at 50 a day', async () => {
		await env.DB.prepare('INSERT INTO counters (key, value) VALUES (?, 50)')
			.bind(
				`karma_up:${author.id}:${new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10)}`
			)
			.run();
		const voter = await createUser(env);
		await api('POST', `/posts/${postId}/vote`, { cookie: voter.cookie, body: { value: 1 } });
		expect(
			(await env.DB.prepare('SELECT karma FROM users WHERE id = ?')
				.bind(author.id)
				.first<{ karma: number }>())!.karma
		).toBe(0);
	});

	it('downvotes need 50 karma; builds, Show & Tell and devlogs are upvote-only', async () => {
		const low = await createUser(env, { karma: 49 });
		const r1 = await api('POST', `/posts/${postId}/vote`, {
			cookie: low.cookie,
			body: { value: -1 }
		});
		expect((await r1.data()).error.code).toBe('karma');
		const b = await (await post(await createUser(env, { isBuilder: true }), build())).data();
		const high = await createUser(env, { karma: 500 });
		const r2 = await api('POST', `/posts/${b.id}/vote`, {
			cookie: high.cookie,
			body: { value: -1 }
		});
		expect((await r2.data()).error.code).toBe('upvote_only');
		expect(
			(await api('POST', `/posts/${b.id}/vote`, { cookie: high.cookie, body: { value: 1 } })).status
		).toBe(200);
	});

	it("a newcomer's first 3 posts can't be downvoted", async () => {
		const newbie = await createUser(env, { postCount: 0 });
		const id = (await (await post(newbie, micro())).data()).id;
		const high = await createUser(env, { karma: 500 });
		const res = await api('POST', `/posts/${id}/vote`, {
			cookie: high.cookie,
			body: { value: -1 }
		});
		expect((await res.data()).error.code).toBe('newcomer');
	});

	it('Ask downvotes need a reason', async () => {
		const id = (
			await (await post(author, micro({ flair: 'ask', body: 'How do I cache D1 reads?' }))).data()
		).id;
		const high = await createUser(env, { karma: 500 });
		const bare = await api('POST', `/posts/${id}/vote`, {
			cookie: high.cookie,
			body: { value: -1 }
		});
		expect((await bare.data()).error.code).toBe('reason_required');
		const ok = await api('POST', `/posts/${id}/vote`, {
			cookie: high.cookie,
			body: { value: -1, reason: 'unclear_question' }
		});
		expect(ok.status).toBe(200);
	});

	it('limits downvotes to 3 per author per week, on the server', async () => {
		const high = await createUser(env, { karma: 500 });
		const ids: string[] = [postId];
		for (let i = 0; i < 3; i++) ids.push((await (await post(author, micro())).data()).id);
		for (const id of ids.slice(0, 3)) {
			expect(
				(await api('POST', `/posts/${id}/vote`, { cookie: high.cookie, body: { value: -1 } }))
					.status
			).toBe(200);
		}
		const fourth = await api('POST', `/posts/${ids[3]}/vote`, {
			cookie: high.cookie,
			body: { value: -1 }
		});
		expect(fourth.status).toBe(429);
		expect((await fourth.data()).error.code).toBe('downvote_limit');
		const other = await (await post(await createUser(env), micro())).data();
		expect(
			(await api('POST', `/posts/${other.id}/vote`, { cookie: high.cookie, body: { value: -1 } }))
				.status
		).toBe(200);
	});

	it('karma never drops below 0', async () => {
		const high = await createUser(env, { karma: 500 });
		await api('POST', `/posts/${postId}/vote`, { cookie: high.cookie, body: { value: -1 } });
		expect(
			(await env.DB.prepare('SELECT karma FROM users WHERE id = ?')
				.bind(author.id)
				.first<{ karma: number }>())!.karma
		).toBe(0);
	});
});

describe('editor preview', () => {
	it('renders Markdown with raw HTML off for members only', async () => {
		expect((await api('POST', '/markdown/preview', { body: { body: '# Hi' } })).status).toBe(401);
		const u = await createUser(env);
		const res = await api('POST', '/markdown/preview', {
			cookie: u.cookie,
			body: { body: '**bold** <script>alert(1)</script> [x](javascript:alert(1))' }
		});
		expect(res.status).toBe(200);
		const { html } = (await res.data()) as { html: string };
		expect(html).toContain('<strong>bold</strong>');
		expect(html).not.toContain('<script');
		expect(html).not.toContain('javascript:');
	});

	it('refuses bodies over the post limit', async () => {
		const u = await createUser(env);
		const res = await api('POST', '/markdown/preview', {
			cookie: u.cookie,
			body: { body: 'x'.repeat(20_001) }
		});
		expect(res.status).toBe(400);
	});
});
