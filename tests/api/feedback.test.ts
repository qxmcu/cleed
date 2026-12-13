// Key user flow 6 (feedback loop) and the build owner's controls: reviewer opens Feedback →
// quick or full → submitted → author notified → author marks Helpful → reviewer gets karma and
// a queue credit → build score recalculated.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestEnv, settle, type TestEnv } from '../helpers/env.ts';
import { count, createUser, type Fixture } from '../helpers/fixtures.ts';
import { apiClient, type Call } from '../helpers/api.ts';
import { HELPFUL_KARMA, QUEUE_COST } from '#lib/shared/progression.ts';

let env: TestEnv;
let dispose: () => Promise<void>;
let api: Call;
beforeAll(async () => {
	({ env, dispose } = await createTestEnv());
	api = apiClient(env);
});
afterAll(() => dispose());

let n = 0;
async function newBuild(owner: Fixture, over: Record<string, unknown> = {}) {
	// One Show & Tell every 48 hours: age the owner's earlier posts so tests can post several.
	await env.DB.prepare(
		'UPDATE posts SET created_at = created_at - 3 * 86400000 WHERE author_id = ?'
	)
		.bind(owner.id)
		.run();
	const res = await api('POST', '/posts', {
		cookie: owner.cookie,
		body: {
			type: 'build',
			flair: 'show_and_tell',
			body: `A small tool, take ${n + 1}.`,
			contentAck: true,
			build: {
				name: `Tool ${++n}`,
				oneLiner: 'Does one thing',
				status: 'wip',
				links: {},
				stack: ['rust']
			},
			...over
		}
	});
	await settle(env);
	expect(res.status).toBe(201);
	return (await res.data()).id as string;
}

const quick = (over: Record<string, unknown> = {}) => ({
	idea: 4,
	design: 3,
	execution: 4,
	usefulness: 5,
	wouldUse: 'yes',
	...over
});
const WORKS = 'The install is one command and the output is readable on a phone.';
const CHANGE = 'I would add a flag for JSON output so it can feed other scripts.';
const full = (over: Record<string, unknown> = {}) =>
	quick({ works: WORKS, change: CHANGE, ...over });

async function review(u: Fixture, buildId: string, body: unknown) {
	const res = await api('POST', `/builds/${buildId}/feedback`, { cookie: u.cookie, body });
	await settle(env);
	return res;
}

const user = (id: string) =>
	env.DB.prepare(
		'SELECT karma, feedback_given, feedback_helpful, queue_credits, craft_rank FROM users WHERE id = ?'
	)
		.bind(id)
		.first<{
			karma: number;
			feedback_given: number;
			feedback_helpful: number;
			queue_credits: number;
			craft_rank: string;
		}>();
const build = (id: string) =>
	env.DB.prepare(
		'SELECT build_score, feedback_count, full_count, queued_at, rating_count FROM builds WHERE post_id = ?'
	)
		.bind(id)
		.first<{
			build_score: number;
			feedback_count: number;
			full_count: number;
			queued_at: number | null;
			rating_count: number;
		}>();

describe('giving feedback', () => {
	it('quick and full reviews; one per person; not on your own or a collaborated build', async () => {
		const owner = await createUser(env, { isBuilder: true });
		const b = await newBuild(owner);
		expect((await review(owner, b, quick())).status).toBe(403);

		const r1 = await createUser(env);
		const res = await review(r1, b, quick());
		expect(res.status).toBe(201);
		expect((await res.data()).isFull).toBe(false);
		expect((await review(r1, b, quick())).status).toBe(409);

		// A full review needs both texts at 40+ characters.
		const r2 = await createUser(env);
		const short = await review(r2, b, quick({ works: 'Nice.', change: CHANGE }));
		expect(short.status).toBe(400);
		expect((await short.data()).error.code).toBe('works');
		expect((await (await review(r2, b, full())).data()).isFull).toBe(true);

		// Ratings must be 1–5 integers; Would use is Yes / Maybe / No.
		const r3 = await createUser(env);
		expect((await review(r3, b, quick({ idea: 6 }))).status).toBe(400);
		expect((await review(r3, b, quick({ wouldUse: 'sure' }))).status).toBe(400);

		// A confirmed collaborator can't review.
		const collab = await createUser(env);
		await api('POST', `/builds/${b}/collaborators`, {
			cookie: owner.cookie,
			body: { handle: collab.handle }
		});
		await api('POST', `/builds/${b}/collaborators/confirm`, {
			cookie: collab.cookie,
			body: { accept: true }
		});
		expect((await review(collab, b, quick())).status).toBe(403);

		const agg = await build(b);
		expect(agg).toMatchObject({ feedback_count: 2, full_count: 1, rating_count: 2 });
		expect((await user(r1.id))?.feedback_given).toBe(1);
		// The author was notified.
		expect(await count(env, 'notifications', "user_id = ? AND type = 'feedback'", owner.id)).toBe(
			2
		);
	});

	it('the build score moves with ratings and upvotes', async () => {
		const owner = await createUser(env, { isBuilder: true });
		const b = await newBuild(owner);
		const before = (await build(b))!.build_score;
		const fan = await createUser(env);
		await review(fan, b, quick({ idea: 5, design: 5, execution: 5, usefulness: 5 }));
		const afterReview = (await build(b))!.build_score;
		expect(afterReview).toBeGreaterThan(before);
		const voter = await createUser(env, { karma: 100 });
		await api('POST', `/posts/${b}/vote`, { cookie: voter.cookie, body: { value: 1 } });
		expect((await build(b))!.build_score).toBeGreaterThan(afterReview);
	});

	it('edits are allowed for 7 days by the reviewer only', async () => {
		const owner = await createUser(env, { isBuilder: true });
		const b = await newBuild(owner);
		const r = await createUser(env);
		const fid = (await (await review(r, b, quick())).data()).id;
		const other = await createUser(env);
		expect(
			(await api('PATCH', `/feedback/${fid}`, { cookie: other.cookie, body: quick() })).status
		).toBe(403);
		const ok = await api('PATCH', `/feedback/${fid}`, { cookie: r.cookie, body: full() });
		expect(ok.status).toBe(200);
		expect((await build(b))!.full_count).toBe(1);
		await env.DB.prepare('UPDATE feedback SET created_at = ? WHERE id = ?')
			.bind(Date.now() - 8 * 86_400_000, fid)
			.run();
		expect(
			(await api('PATCH', `/feedback/${fid}`, { cookie: r.cookie, body: quick() })).status
		).toBe(403);
	});
});

describe('Helpful, replies and private feedback', () => {
	it('Helpful on a full review: karma, queue credit, Marks progress; undo within 24 h only', async () => {
		const owner = await createUser(env, { isBuilder: true });
		const b = await newBuild(owner);
		const r = await createUser(env);
		const fid = (await (await review(r, b, full())).data()).id;

		// Only the builder marks Helpful.
		expect(
			(await api('POST', `/feedback/${fid}/helpful`, { cookie: r.cookie, body: { on: true } }))
				.status
		).toBe(403);
		const res = await api('POST', `/feedback/${fid}/helpful`, {
			cookie: owner.cookie,
			body: { on: true }
		});
		expect(await res.data()).toMatchObject({ helpful: true, counts: true });
		await settle(env);
		expect(await user(r.id)).toMatchObject({
			karma: HELPFUL_KARMA,
			feedback_helpful: 1,
			queue_credits: 1
		});
		expect(await count(env, 'notifications', "user_id = ? AND type = 'helpful'", r.id)).toBe(1);

		// Undo within 24 h reverses it.
		await api('POST', `/feedback/${fid}/helpful`, { cookie: owner.cookie, body: { on: false } });
		expect(await user(r.id)).toMatchObject({ karma: 0, feedback_helpful: 0, queue_credits: 0 });

		// After 24 h it can't be undone.
		await api('POST', `/feedback/${fid}/helpful`, { cookie: owner.cookie, body: { on: true } });
		await env.DB.prepare('UPDATE feedback SET helpful_at = ? WHERE id = ?')
			.bind(Date.now() - 25 * 3_600_000, fid)
			.run();
		const locked = await api('POST', `/feedback/${fid}/helpful`, {
			cookie: owner.cookie,
			body: { on: false }
		});
		expect(locked.status).toBe(403);
		expect((await locked.data()).error.code).toBe('helpful_locked');
	});

	it('quick feedback can be marked Helpful but earns nothing', async () => {
		const owner = await createUser(env, { isBuilder: true });
		const b = await newBuild(owner);
		const r = await createUser(env);
		const fid = (await (await review(r, b, quick())).data()).id;
		const res = await api('POST', `/feedback/${fid}/helpful`, {
			cookie: owner.cookie,
			body: { on: true }
		});
		expect(await res.data()).toMatchObject({ helpful: true, counts: false });
		expect(await user(r.id)).toMatchObject({ karma: 0, queue_credits: 0 });
	});

	it('one public reply per review, from the builder', async () => {
		const owner = await createUser(env, { isBuilder: true });
		const b = await newBuild(owner);
		const r = await createUser(env);
		const fid = (await (await review(r, b, quick())).data()).id;
		const say = (u: Fixture, body: string) =>
			api('POST', `/feedback/${fid}/reply`, { cookie: u.cookie, body: { body } });
		expect((await say(r, 'Me again')).status).toBe(403);
		expect((await say(owner, 'Thanks, fixed in v2.')).status).toBe(200);
		expect((await say(owner, 'And another')).status).toBe(409);
		const list = await (await api('GET', `/builds/${b}/feedback`)).data();
		expect(list.items[0].reply).toBe('Thanks, fixed in v2.');
	});

	it('private feedback: others see only the count; the reviewer still sees their own', async () => {
		const owner = await createUser(env, { isBuilder: true });
		const b = await newBuild(owner);
		const r = await createUser(env);
		await review(r, b, full());
		await review(await createUser(env), b, quick());
		await api('PATCH', `/builds/${b}`, { cookie: owner.cookie, body: { feedbackPrivate: true } });

		const anon = await (await api('GET', `/builds/${b}/feedback`)).data();
		expect(anon).toMatchObject({ items: [], hidden: true });
		const summary = await (await api('GET', `/builds/${b}/feedback/summary`)).data();
		expect(summary).toMatchObject({ count: 2, visible: false, averages: null });

		const mine = await (await api('GET', `/builds/${b}/feedback`, { cookie: r.cookie })).data();
		expect(mine.items).toHaveLength(1);
		expect(mine.items[0].mine).toBe(true);
		const ownerView = await (
			await api('GET', `/builds/${b}/feedback`, { cookie: owner.cookie })
		).data();
		expect(ownerView.items).toHaveLength(2);
	});

	it('sorts by lowest rating and filters by rating, keyset-paged', async () => {
		const owner = await createUser(env, { isBuilder: true });
		const b = await newBuild(owner);
		for (const v of [5, 1, 3, 2, 4]) {
			await review(
				await createUser(env),
				b,
				quick({ idea: v, design: v, execution: v, usefulness: v })
			);
		}
		const low = await (await api('GET', `/builds/${b}/feedback?sort=lowest`)).data();
		expect(low.items.map((i: { average: number }) => i.average)).toEqual([1, 2, 3, 4, 5]);
		const threes = await (await api('GET', `/builds/${b}/feedback?rating=3`)).data();
		expect(threes.items.map((i: { average: number }) => i.average)).toEqual([3]);
	});
});

describe('the feedback queue', () => {
	it(`${QUEUE_COST} helpful full reviews buy one queue slot; 3 full reviews take it out`, async () => {
		const reviewer = await createUser(env, { isBuilder: true });
		const owners = [
			await createUser(env, { isBuilder: true }),
			await createUser(env, { isBuilder: true })
		];
		for (const o of owners) {
			const ob = await newBuild(o);
			const fid = (await (await review(reviewer, ob, full())).data()).id;
			await api('POST', `/feedback/${fid}/helpful`, { cookie: o.cookie, body: { on: true } });
		}
		expect((await user(reviewer.id))?.queue_credits).toBe(2);

		// Flow 5: the reviewer's next build enters the queue on its own and spends the credits.
		const mine = await newBuild(reviewer);
		expect((await build(mine))?.queued_at).toBeTypeOf('number');
		expect((await user(reviewer.id))?.queue_credits).toBe(0);

		// Without credits, Request feedback explains the rule.
		const second = await newBuild(reviewer);
		const res = await api('POST', `/builds/${second}/request-feedback`, {
			cookie: reviewer.cookie
		});
		expect(res.status).toBe(403);
		expect((await res.data()).error.code).toBe('queue_credits');

		for (let i = 0; i < 3; i++) await review(await createUser(env), mine, full());
		expect((await build(mine))?.queued_at).toBeNull();
	});
});

describe('owner controls', () => {
	it('status, pin to profile (max 6), and only the builder', async () => {
		const owner = await createUser(env, { isBuilder: true });
		const other = await createUser(env);
		const b = await newBuild(owner);
		expect(
			(await api('PATCH', `/builds/${b}`, { cookie: other.cookie, body: { status: 'launched' } }))
				.status
		).toBe(403);
		const res = await api('PATCH', `/builds/${b}`, {
			cookie: owner.cookie,
			body: { status: 'launched', featured: true }
		});
		expect(await res.data()).toMatchObject({ featured: true, status: 'launched' });
		const ids = [b];
		for (let i = 0; i < 5; i++) {
			const x = await newBuild(owner);
			ids.push(x);
			await api('PATCH', `/builds/${x}`, { cookie: owner.cookie, body: { featured: true } });
		}
		const seventh = await newBuild(owner);
		const full = await api('PATCH', `/builds/${seventh}`, {
			cookie: owner.cookie,
			body: { featured: true }
		});
		expect((await full.data()).error.code).toBe('featured_full');
		// Reorder.
		const reordered = [...ids].reverse();
		expect(
			(await api('PUT', '/me/featured', { cookie: owner.cookie, body: { ids: reordered } })).status
		).toBe(200);
		const first = await env.DB.prepare(
			'SELECT post_id FROM builds WHERE featured_order = 1 AND post_id IN (' +
				ids.map(() => '?').join(',') +
				')'
		)
			.bind(...ids)
			.first<{ post_id: string }>();
		expect(first?.post_id).toBe(reordered[0]);
	});

	it('collaborators show only after they confirm', async () => {
		const owner = await createUser(env, { isBuilder: true });
		const b = await newBuild(owner);
		const c1 = await createUser(env);
		const add = await api('POST', `/builds/${b}/collaborators`, {
			cookie: owner.cookie,
			body: { handle: `@${c1.handle}` }
		});
		expect(add.status).toBe(201);
		await settle(env);
		expect(await count(env, 'notifications', "user_id = ? AND type = 'collab_invite'", c1.id)).toBe(
			1
		);
		const page = async () =>
			(await (await api('GET', `/posts/${b}`)).data()).post.build.collaborators as unknown[];
		expect(await page()).toHaveLength(0);
		await api('POST', `/builds/${b}/collaborators/confirm`, {
			cookie: c1.cookie,
			body: { accept: true }
		});
		expect(await page()).toHaveLength(1);
		// The collaborator can leave.
		await api('DELETE', `/builds/${b}/collaborators/${c1.id}`, { cookie: c1.cookie });
		expect(await page()).toHaveLength(0);
	});
});
