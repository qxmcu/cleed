// The signed-out landing page shows real content only: Ship Friday's leaderboard needs 3 real
// entries this week, and "Built on Cleed" needs 3 builds or devlogs that earned feedback or
// upvotes (or that an admin featured). Below that, each block is null and the page falls back
// to its illustration or hides the section.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestEnv, type TestEnv } from '../helpers/env.ts';
import { createUser, type Fixture } from '../helpers/fixtures.ts';
import { apiClient, type Call } from '../helpers/api.ts';
import { Db } from '#lib/server/db.ts';
import { ulid } from '#lib/shared/ulid.ts';
import { landingShipFriday, landingShowcase } from '#lib/server/content/landing.ts';
import { istWeek } from '#lib/server/content/ship-friday.ts';

let env: TestEnv;
let dispose: () => Promise<void>;
let api: Call;
let db: Db;
beforeAll(async () => {
	({ env, dispose } = await createTestEnv());
	api = apiClient(env);
	db = new Db(env.DB);
});
afterAll(() => dispose());

let n = 0;
async function post(
	author: Fixture,
	opts: {
		type?: 'build' | 'devlog' | 'discussion';
		title?: string | null;
		feedback?: number;
		comments?: number;
		score?: number;
		mature?: boolean;
	} = {}
) {
	n += 1;
	const id = ulid(Date.now() + n);
	const type = opts.type ?? 'build';
	const title = opts.title === undefined ? `Thing ${n}` : opts.title;
	const now = Date.now() + n;
	await env.DB.prepare(
		`INSERT INTO posts (id, author_id, type, title, body, body_masked, body_html, body_html_masked, flair,
		                    last_activity_at, created_at, slug, score, comment_count, is_mature)
		 VALUES (?, ?, ?, ?, 'Body', 'Body', '<p>Body</p>', '<p>Body</p>', ?, ?, ?, 'thing', ?, ?, ?)`
	)
		.bind(
			id,
			author.id,
			type,
			title,
			type === 'devlog' ? 'devlog' : type === 'discussion' ? 'discussion' : 'show_and_tell',
			now,
			now,
			opts.score ?? 0,
			opts.comments ?? 0,
			opts.mature ? 1 : 0
		)
		.run();
	if (type === 'build')
		await env.DB.prepare(
			`INSERT INTO builds (post_id, name, one_liner, links, feedback_count) VALUES (?, ?, 'A tool', '{}', ?)`
		)
			.bind(id, title ?? '', opts.feedback ?? 0)
			.run();
	return id;
}

describe('Built on Cleed', () => {
	it('stays hidden until 3 posts earned feedback or upvotes, and never shows weak posts', async () => {
		const adult = await createUser(env, { ageBand: '18+' });
		const teen = await createUser(env, { ageBand: '14-17' });
		// None of these qualify.
		await post(adult); // no feedback, no upvotes
		await post(adult, { score: 2 }); // 2 upvotes
		await post(adult, { type: 'devlog', title: null, comments: 4 }); // untitled
		await post(adult, { type: 'devlog', title: '   ', comments: 4 }); // blank title
		await post(adult, { feedback: 2, mature: true }); // Mature
		await post(teen, { feedback: 3 }); // an under-18's post
		await post(adult, { type: 'discussion', score: 9 }); // not a build or devlog
		expect(await landingShowcase(db)).toBeNull();

		const a = await post(adult, { feedback: 1 });
		const b = await post(adult, { type: 'devlog', title: 'Week 3 devlog', comments: 1 });
		expect(await landingShowcase(db)).toBeNull();
		const c = await post(adult, { score: 3 });
		const items = (await landingShowcase(db))!;
		expect(items.map((i) => i.id).sort()).toEqual([a, b, c].sort());
		expect(items.every((i) => i.title.trim().length > 0)).toBe(true);
		const devlog = items.find((i) => i.id === b)!;
		expect(devlog).toMatchObject({ type: 'devlog', title: 'Week 3 devlog', feedback: 1 });
		expect(devlog.url).toBe(`/p/${b}/thing`);
	});

	it('admins can feature a build or devlog; featured posts come first', async () => {
		const admin = await createUser(env, { role: 'admin' });
		const member = await createUser(env);
		const author = await createUser(env);
		const plain = await post(author); // would not qualify on its own
		const forbidden = await api('PUT', `/admin/posts/${plain}/featured`, {
			cookie: member.cookie,
			body: { on: true }
		});
		expect(forbidden.status).toBe(403);
		const res = await api('PUT', `/admin/posts/${plain}/featured`, {
			cookie: admin.cookie,
			body: { on: true }
		});
		expect(res.status).toBe(200);
		expect((await landingShowcase(db))![0]!.id).toBe(plain);

		const talk = await post(author, { type: 'discussion' });
		const wrong = await api('PUT', `/admin/posts/${talk}/featured`, {
			cookie: admin.cookie,
			body: { on: true }
		});
		expect(wrong.status).toBe(400);
		expect((await wrong.data()).error.code).toBe('feature_type');

		await api('PUT', `/admin/posts/${plain}/featured`, {
			cookie: admin.cookie,
			body: { on: false }
		});
		expect((await landingShowcase(db))!.some((i) => i.id === plain)).toBe(false);
	});
});

describe('Ship Friday on the landing page', () => {
	it('shows a leaderboard only with 3 or more real entries this week', async () => {
		const week = istWeek(Date.now());
		const enter = async () => {
			const u = await createUser(env, { isBuilder: true });
			const id = await post(u);
			await env.DB.prepare(
				'INSERT INTO ship_friday (week, build_id, user_id, created_at) VALUES (?, ?, ?, ?)'
			)
				.bind(week, id, u.id, Date.now())
				.run();
			return u;
		};
		// Entries from another week never count.
		const old = await createUser(env, { isBuilder: true });
		const oldBuild = await post(old);
		await env.DB.prepare(
			"INSERT INTO ship_friday (week, build_id, user_id, rank) VALUES ('2026-W01', ?, ?, 1)"
		)
			.bind(oldBuild, old.id)
			.run();
		await enter();
		await enter();
		expect(await landingShipFriday(db)).toBeNull();
		const third = await enter();
		const sf = (await landingShipFriday(db))!;
		expect(sf.week).toBe(week);
		expect(sf.entries).toHaveLength(3);
		expect(sf.entries.map((e) => e.position)).toEqual([1, 2, 3]);
		expect(sf.entries.some((e) => e.builder === third.handle)).toBe(true);
	});
});
