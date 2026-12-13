// Fail-open human check (blueprint › Bot shield): Turnstile runs once, on a new account's first
// post. Sign-in has no Turnstile (see auth.test.ts). A blocked widget never blocks the post.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestEnv, settle, type TestEnv } from '../helpers/env.ts';
import { createUser, type Fixture } from '../helpers/fixtures.ts';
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
	body: `First note ${++n} about caching.`,
	contentAck: true,
	...over
});

async function post(u: Fixture, body: unknown) {
	const res = await api('POST', '/posts', { cookie: u.cookie, body });
	await settle(env);
	return res;
}

const fresh = () =>
	createUser(env, { postCount: 0, humanCheck: null, createdAt: Date.now() - 3_600_000 });
const userRow = (id: string) =>
	env.DB.prepare('SELECT human_check FROM users WHERE id = ?')
		.bind(id)
		.first<{ human_check: string | null }>();
const postRow = (id: string) =>
	env.DB.prepare('SELECT status, held_reason FROM posts WHERE id = ?')
		.bind(id)
		.first<{ status: string; held_reason: string | null }>();

describe('first-post human check', () => {
	it('a valid Turnstile token posts live and marks the account as passed', async () => {
		const u = await fresh();
		const res = await post(u, micro({ turnstileToken: 'ok' }));
		expect(res.status).toBe(201);
		const data = await res.data();
		expect(data.status).toBe('live');
		expect(data.heldReason).toBeNull();
		expect((await userRow(u.id))?.human_check).toBe('passed');
		// Checked once: later posts need no token.
		const next = await (await post(u, micro())).data();
		expect(next.status).toBe('live');
	});

	it('a blocked widget (no token) still posts, held for review, with the account unverified', async () => {
		const u = await fresh();
		const res = await post(u, micro());
		expect(res.status).toBe(201);
		const data = await res.data();
		expect(data.status).toBe('held');
		expect(data.heldReason).toBe('human_check');
		expect(await postRow(data.id)).toEqual({ status: 'held', held_reason: 'human_check' });
		expect((await userRow(u.id))?.human_check).toBe('unverified');
		// Held posts stay out of the public feed.
		const feed = await (await api('GET', '/feed?tab=latest')).data();
		expect(feed.items.some((i: { id: string }) => i.id === data.id)).toBe(false);
		// Only the first post is held; the check doesn't repeat.
		expect((await (await post(u, micro())).data()).status).toBe('live');
	});

	it('a token siteverify rejects is treated the same as no token', async () => {
		const u = await fresh();
		const data = await (await post(u, micro({ turnstileToken: 'fail' }))).data();
		expect(data.status).toBe('held');
		expect((await userRow(u.id))?.human_check).toBe('unverified');
	});

	it('unverified new accounts get the stricter write limit', async () => {
		const u = await fresh();
		await post(u, micro());
		const seen: string[] = [];
		const original = env.RL_WRITE_NEW;
		env.RL_WRITE_NEW = {
			limit: async ({ key }: { key: string }) => (seen.push(key), { success: false })
		} as unknown as typeof env.RL_WRITE_NEW;
		try {
			expect((await post(u, micro())).status).toBe(429);
			expect(seen).toEqual([`user:${u.id}`]);
			// A verified account never touches the stricter limiter.
			const ok = await createUser(env);
			expect((await post(ok, micro())).status).toBe(201);
			expect(seen).toHaveLength(1);
		} finally {
			env.RL_WRITE_NEW = original;
		}
	});

	it('unverified accounts keep the link block for 7 days, not 24 hours', async () => {
		const u = await createUser(env, {
			postCount: 1,
			humanCheck: 'unverified',
			createdAt: Date.now() - 3 * 86_400_000
		});
		const res = await post(u, micro({ body: 'See https://example.com for more' }));
		expect(res.status).toBe(403);
		expect((await res.data()).error.code).toBe('link_blocked');
		const passed = await createUser(env, { createdAt: Date.now() - 3 * 86_400_000 });
		expect((await post(passed, micro({ body: 'See https://example.com for more' }))).status).toBe(
			201
		);
	});

	it('admins skip the check', async () => {
		const a = await createUser(env, { postCount: 0, humanCheck: null, role: 'admin' });
		expect((await (await post(a, micro())).data()).status).toBe('live');
		expect((await userRow(a.id))?.human_check).toBeNull();
	});
});
