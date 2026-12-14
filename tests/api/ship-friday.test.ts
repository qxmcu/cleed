// Key user flow 7 (Ship Friday, IST): entry rules (Builders with 2 helpful full reviews that
// week, 1 build each, Friday 00:00 – Sunday 23:59) and the Monday scoring job (votes from
// accounts under 7 days old removed, top 5 get a Mark, karma and a notification).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestEnv, settle, type TestEnv } from '../helpers/env.ts';
import { count, createUser, type Fixture } from '../helpers/fixtures.ts';
import { apiClient, type Call } from '../helpers/api.ts';
import { signJob } from '#lib/server/jobs.ts';
import {
	enterShipFriday,
	entriesOpen,
	istWeek,
	istWeekStart,
	weekBounds,
	weekLabel
} from '#lib/server/content/ship-friday.ts';
import type { Actor } from '#lib/server/permissions.ts';
import { SHIP_FRIDAY_KARMA } from '#lib/shared/progression.ts';

let env: TestEnv;
let dispose: () => Promise<void>;
let api: Call;
beforeAll(async () => {
	({ env, dispose } = await createTestEnv());
	api = apiClient(env);
});
afterAll(() => dispose());

const DAY = 86_400_000;
let n = 0;
async function newBuild(owner: Fixture) {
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
			body: `A launch-week tool, take ${++n}.`,
			contentAck: true,
			build: { name: `Launch ${n}`, oneLiner: 'Ships', status: 'launched', links: {}, stack: [] }
		}
	});
	await settle(env);
	expect(res.status).toBe(201);
	return (await res.data()).id as string;
}

async function helpfulReview(reviewer: Fixture) {
	const owner = await createUser(env, { isBuilder: true });
	const b = await newBuild(owner);
	const res = await api('POST', `/builds/${b}/feedback`, {
		cookie: reviewer.cookie,
		body: {
			idea: 4,
			design: 4,
			execution: 4,
			usefulness: 4,
			wouldUse: 'yes',
			works: 'The setup is quick and the docs answer the first questions.',
			change: `A dark theme would help a lot at night, note ${n}.`
		}
	});
	await settle(env);
	if (res.status !== 201) throw new Error(JSON.stringify(await res.data()));
	const fid = (await res.data()).id as string;
	const h = await api('POST', `/feedback/${fid}/helpful`, {
		cookie: owner.cookie,
		body: { on: true }
	});
	expect(await h.data()).toMatchObject({ helpful: true, counts: true });
	await settle(env);
}

const actor = (u: Fixture, isBuilder: boolean) =>
	({ id: u.id, isBuilder, role: 'member', isCommunityMod: false }) as unknown as Actor;

/** Friday 01:00 IST of the current IST week. */
const friday = () => istWeekStart(Date.now()) + 4 * DAY + 3_600_000;

describe('week maths (IST)', () => {
	it('labels ISO weeks and opens Friday 00:00 to Sunday 23:59 IST', () => {
		// Friday 11 Dec 2026, 00:00 IST = Thursday 10 Dec, 18:30 UTC.
		const fri = Date.UTC(2026, 11, 10, 18, 30);
		expect(istWeek(fri)).toBe('2026-W50');
		expect(entriesOpen(fri)).toBe(true);
		expect(entriesOpen(fri - 1)).toBe(false);
		const monday = Date.UTC(2026, 11, 13, 18, 30); // Mon 14 Dec 00:00 IST
		expect(entriesOpen(monday - 1)).toBe(true);
		expect(entriesOpen(monday)).toBe(false);
		expect(weekBounds('2026-W50')).toEqual({ start: monday - 7 * DAY, end: monday });
		expect(weekBounds('2026-W54')).toBeNull();
		expect(weekLabel('2026-W50')).toBe('7 Dec – 13 Dec 2026');
	});
});

describe('entry rules', () => {
	it('needs Builder + 2 helpful reviews this week, entries open, one build each', async () => {
		const me = await createUser(env, { isBuilder: true });
		const b1 = await newBuild(me);
		const b2 = await newBuild(me);
		const fri = friday();
		// No helpful reviews yet.
		expect(await enterShipFriday(env, actor(me, true), b1, fri)).toBe(false);
		await helpfulReview(me);
		expect(await enterShipFriday(env, actor(me, true), b1, fri)).toBe(false);
		await helpfulReview(me);
		// Entries closed on Thursday.
		expect(await enterShipFriday(env, actor(me, true), b1, fri - 2 * 3_600_000)).toBe(false);
		// Members aren't Builders.
		expect(await enterShipFriday(env, actor(me, false), b1, fri)).toBe(false);
		expect(await enterShipFriday(env, actor(me, true), b1, fri)).toBe(true);
		// One build per person per week.
		expect(await enterShipFriday(env, actor(me, true), b2, fri)).toBe(false);
		expect(await count(env, 'ship_friday', 'user_id = ?', me.id)).toBe(1);
	});
});

describe('scoring job', () => {
	const week = '2026-W40';
	const path = '/api/jobs/ship-friday';
	async function runJob(body: string) {
		const headers = await signJob('jobs-secret', 'POST', path, body);
		return api('POST', '/jobs/ship-friday', { headers, raw: body || undefined });
	}

	it('ranks by build score without new-account votes; top 5 get Mark, karma, bell; idempotent', async () => {
		const builders: Fixture[] = [];
		const builds: string[] = [];
		for (let i = 0; i < 6; i++) {
			const u = await createUser(env, { isBuilder: true });
			builders.push(u);
			const id = await newBuild(u);
			builds.push(id);
			await env.DB.prepare(
				'INSERT INTO ship_friday (week, build_id, user_id, created_at) VALUES (?, ?, ?, ?)'
			)
				.bind(week, id, u.id, Date.now() + i)
				.run();
		}
		// Votes are cast before the week closes (later ones don't count).
		const voted = weekBounds(week)!.end - 60_000;
		const old = voted - 30 * DAY;
		// builds[5] gets 3 upvotes from old accounts; builds[0] gets 10 from accounts 1 day old.
		for (let i = 0; i < 3; i++) {
			const v = await createUser(env, { createdAt: old });
			await env.DB.prepare(
				"INSERT INTO votes (user_id, target_type, target_id, target_author_id, value, weight, created_at) VALUES (?, 'post', ?, ?, 1, 1, ?)"
			)
				.bind(v.id, builds[5], builders[5]!.id, voted)
				.run();
		}
		for (let i = 0; i < 10; i++) {
			const v = await createUser(env, { createdAt: voted - DAY });
			await env.DB.prepare(
				"INSERT INTO votes (user_id, target_type, target_id, target_author_id, value, weight, created_at) VALUES (?, 'post', ?, ?, 1, 1, ?)"
			)
				.bind(v.id, builds[0], builders[0]!.id, voted)
				.run();
		}
		// A vote after the close doesn't move the ranking.
		for (let i = 0; i < 20; i++) {
			const v = await createUser(env, { createdAt: old });
			await env.DB.prepare(
				"INSERT INTO votes (user_id, target_type, target_id, target_author_id, value, weight, created_at) VALUES (?, 'post', ?, ?, 1, 1, ?)"
			)
				.bind(v.id, builds[1], builders[1]!.id, Date.now())
				.run();
		}

		const bad = await signJob('nope', 'POST', path, '');
		expect((await api('POST', '/jobs/ship-friday', { headers: bad })).status).toBe(403);
		expect((await runJob(JSON.stringify({ week: 'soon' }))).status).toBe(404);

		const res = await runJob(JSON.stringify({ week }));
		expect(res.status).toBe(200);
		expect(await res.data()).toMatchObject({ week, scored: 6, closed: true });
		await settle(env);

		const rank = async (id: string) =>
			(
				await env.DB.prepare('SELECT rank FROM ship_friday WHERE week = ? AND build_id = ?')
					.bind(week, id)
					.first<{ rank: number }>()
			)?.rank;
		expect(await rank(builds[5]!)).toBe(1);
		expect(await rank(builds[0]!)).not.toBe(1);

		const marks = await count(
			env,
			'marks',
			"mark = 'ship_friday_top5' AND user_id IN (" + builders.map(() => '?').join(',') + ')',
			...builders.map((b) => b.id)
		);
		expect(marks).toBe(5);
		const winner = await env.DB.prepare('SELECT karma FROM users WHERE id = ?')
			.bind(builders[5]!.id)
			.first<{ karma: number }>();
		expect(winner?.karma).toBeGreaterThanOrEqual(SHIP_FRIDAY_KARMA);
		expect(
			await count(env, 'notifications', "user_id = ? AND type = 'ship_friday'", builders[5]!.id)
		).toBe(1);

		// Re-running recomputes ranks but hands out nothing twice.
		expect((await runJob(JSON.stringify({ week }))).status).toBe(200);
		await settle(env);
		expect(
			await count(
				env,
				'karma_events',
				"user_id = ? AND reason = 'ship_friday_top5'",
				builders[5]!.id
			)
		).toBe(1);
		expect(
			await count(env, 'notifications', "user_id = ? AND type = 'ship_friday'", builders[5]!.id)
		).toBe(1);

		// Public results.
		const pub = await api('GET', `/ship-friday/${week}`);
		const data = await pub.data();
		expect(data.entries).toHaveLength(6);
		expect(data.entries[0]).toMatchObject({ rank: 1, build: { id: builds[5] } });
	});

	it('does not score a week that has not closed', async () => {
		const res = await runJob(JSON.stringify({ week: istWeek(Date.now()) }));
		expect(await res.data()).toMatchObject({ closed: false, scored: 0 });
	});
});
