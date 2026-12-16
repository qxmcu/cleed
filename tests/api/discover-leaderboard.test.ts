// Discover builds as the product leaderboard (build-spec › Discover builds): the AI checks a
// listing before it goes up and sends back what to fix; when it can't answer, the plain checks
// decide. Its estimate shows beside the listing; upvotes still rank. A top-4 spot held for 24
// hours (hourly job) earns a README badge, served only while the listing is up.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { apiClient, type Call } from '../helpers/api.ts';
import { createTestEnv, type TestEnv } from '../helpers/env.ts';
import { count, createUser, type Fixture } from '../helpers/fixtures.ts';
import { ulid } from '#lib/shared/ulid.ts';
import { listingProviders } from '#lib/server/content/discover-ai.ts';
import { refreshDiscoverTop } from '#lib/server/content/discover-top.ts';
import { serveBadge, topBadgeLookup } from '#lib/server/badges.ts';
import { DISCOVER_TOP_HOLD_MS, weekBoard } from '#lib/shared/discover.ts';

let env: TestEnv;
let dispose: () => Promise<void>;
let call: Call;
beforeAll(async () => {
	({ env, dispose } = await createTestEnv());
	call = apiClient(env);
});
afterAll(() => dispose());

const old = () => createUser(env, { createdAt: Date.now() - 30 * 86_400_000 });

async function insertBuild(author: Fixture, name: string) {
	const id = ulid();
	const now = Date.now();
	await env.DB.prepare(
		`INSERT INTO posts (id, author_id, type, title, body, body_masked, body_html, body_html_masked, flair,
		                    last_activity_at, created_at, slug)
		 VALUES (?, ?, 'build', ?, 'A small tool.', 'A small tool.', '<p>A small tool.</p>', '<p>A small tool.</p>',
		         'show_and_tell', ?, ?, 'tool')`
	)
		.bind(id, author.id, name, now, now)
		.run();
	await env.DB.prepare(
		`INSERT INTO builds (post_id, name, one_liner, links) VALUES (?, ?, 'A small tool', '{}')`
	)
		.bind(id, name)
		.run();
	return id;
}

const list = (who: Fixture, postId: string, body: Record<string, unknown>) =>
	call('POST', '/discover', { cookie: who.cookie, body: { postId, ...body } });

describe('the AI listing check', () => {
	it('sends back what to fix, one message per field, and stores nothing', async () => {
		const maker = await old();
		const build = await insertBuild(maker, 'Placeholder');
		const res = await list(maker, build, { tagline: 'asdf', description: 'lorem ipsum' });
		expect(res.status).toBe(422);
		const { error } = await res.data();
		expect(error.code).toBe('listing_needs_fixes');
		expect(error.field).toBe('tagline');
		expect(error.issues).toEqual([
			{ field: 'tagline', message: 'The tagline looks like placeholder text.' },
			{ field: 'description', message: 'The description looks like placeholder text.' }
		]);
		expect(await count(env, 'discover_listings', 'post_id = ?', build)).toBe(0);

		const fixed = await list(maker, build, {
			tagline: 'Track habits in one tap',
			description: 'Streaks and reminders.'
		});
		expect(fixed.status).toBe(201);
		expect(await fixed.data()).toMatchObject({ listed: true, aiScore: 6 });
		const page = await (await call('GET', '/discover?period=new')).data();
		expect(page.items.find((i: { id: string }) => i.id === build)).toMatchObject({ aiScore: 6 });
	});

	it('falls back to the plain checks when the AI has no valid answer', async () => {
		const maker = await old();
		const build = await insertBuild(maker, 'Fallback');
		listingProviders.set(env, { check: async () => null });
		try {
			const res = await list(maker, build, { tagline: 'asdf' });
			expect(res.status).toBe(201);
			expect(await res.data()).toMatchObject({ listed: true, aiScore: null });
		} finally {
			listingProviders.delete(env);
		}
		expect(await count(env, 'discover_listings', 'post_id = ? AND ai_score IS NULL', build)).toBe(
			1
		);
	});

	it('runs only after the plain checks pass, so refused saves spend nothing', async () => {
		const maker = await old();
		const build = await insertBuild(maker, 'Spend');
		let calls = 0;
		listingProviders.set(env, {
			check: async () => ((calls += 1), { issues: [], score: 5, reason: 'Fine.' })
		});
		try {
			await list(maker, build, { tagline: '' });
			await list(maker, build, { tagline: 'Ok', repoUrl: 'http://insecure.test' });
			expect(calls).toBe(0);
			expect((await list(maker, build, { tagline: 'Ok tool' })).status).toBe(201);
			expect(calls).toBe(1);
		} finally {
			listingProviders.delete(env);
		}
	});
});

describe('top-4 badges', () => {
	it('earn a badge after 24 hours in the top 4, with enough upvotes, and serve it while listed', async () => {
		// A clean board: earlier tests' listings have no upvotes, so they can't hold a spot.
		const makers = await Promise.all([old(), old(), old(), old(), old()]);
		const builds: string[] = [];
		for (const [i, m] of makers.entries()) {
			const id = await insertBuild(m, `Top ${i}`);
			expect((await list(m, id, { tagline: `Tool number ${i}` })).status).toBe(201);
			builds.push(id);
		}
		// Upvotes 9, 8, 7, 6 and 2: the fifth is below the minimum of 3 anyway.
		const ups = [9, 8, 7, 6, 2];
		for (const [i, id] of builds.entries())
			await env.DB.prepare('UPDATE discover_listings SET upvotes = ? WHERE post_id = ?')
				.bind(ups[i], id)
				.run();

		const t0 = Date.now();
		await refreshDiscoverTop(env, t0);
		const week = weekBoard(t0);
		expect(await count(env, 'discover_top_holders', 'board = ?', 'all')).toBe(4);
		expect(await count(env, 'discover_top_holders', 'board = ?', week)).toBe(4);
		expect(await count(env, 'discover_badges', '1 = 1')).toBe(0);

		// The fourth drops out before 24 hours; the others stay.
		await env.DB.prepare('UPDATE discover_listings SET upvotes = 1 WHERE post_id = ?')
			.bind(builds[3])
			.run();
		await refreshDiscoverTop(env, t0 + 3_600_000);
		expect(await count(env, 'discover_top_holders', 'post_id = ?', builds[3])).toBe(0);

		const later = t0 + DISCOVER_TOP_HOLD_MS + 60_000;
		const { awarded } = await refreshDiscoverTop(env, later);
		const sameWeek = weekBoard(later) === week;
		expect(awarded).toBe(sameWeek ? 6 : 3);
		expect(await count(env, 'discover_badges', 'post_id = ? AND board = ?', builds[0], 'all')).toBe(
			1
		);
		expect(await count(env, 'discover_badges', 'post_id = ?', builds[3])).toBe(0);
		expect(await count(env, 'discover_badges', 'post_id = ?', builds[4])).toBe(0);
		expect(
			await count(env, 'notifications', "user_id = ? AND type = 'discover_top'", makers[0]!.id)
		).toBeGreaterThan(0);
		// Running again awards nothing new.
		expect((await refreshDiscoverTop(env, later + 3_600_000)).awarded).toBe(0);

		const get = (path: string) =>
			serveBadge(
				new Request(`https://cleed.fyi${path}`),
				new URL(`https://cleed.fyi${path}`),
				topBadgeLookup(env)
			);
		const earned = await get(`/badge/top/${builds[0]}/all.svg`);
		expect(earned.status).toBe(200);
		expect(await earned.text()).toContain('Top 4 · all time');
		expect(earned.headers.get('set-cookie')).toBeNull();
		expect((await get(`/badge/top/${builds[3]}/all.svg`)).status).toBe(404);

		// Taken down by an admin: the badge stops being served.
		await env.DB.prepare('UPDATE discover_listings SET removed = 1 WHERE post_id = ?')
			.bind(builds[0])
			.run();
		expect((await get(`/badge/top/${builds[0]}/all.svg`)).status).toBe(404);
	});
});
