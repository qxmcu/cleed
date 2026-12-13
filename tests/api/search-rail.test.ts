// Search (posts, builds, people) over FTS5, and the feed pages' right rail.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ftsQuery } from '#lib/server/content/search.ts';
import { pickCards } from '#lib/server/content/rail.ts';
import { apiClient, type Call } from '../helpers/api.ts';
import { createTestEnv, settle, type TestEnv } from '../helpers/env.ts';
import { createUser, type Fixture } from '../helpers/fixtures.ts';

let env: TestEnv;
let dispose: () => Promise<void>;
let call: Call;
let author: Fixture;

beforeAll(async () => {
	({ env, dispose } = await createTestEnv());
	call = apiClient(env);
	author = await createUser(env, { isBuilder: true });
});
afterAll(() => dispose?.());

async function post(title: string, extra: Record<string, unknown> = {}) {
	const res = await call('POST', '/posts', {
		cookie: author.cookie,
		body: {
			type: 'post',
			title,
			body: 'Body about ' + title,
			flair: 'ask',
			contentAck: true,
			...extra
		}
	});
	expect(res.status).toBe(201);
	await settle(env);
	return (await res.data()).id as string;
}

describe('ftsQuery', () => {
	it('quotes every word, prefixes the last, and drops FTS syntax', () => {
		expect(ftsQuery('weather cli')).toBe('"weather" "cli"*');
		expect(ftsQuery('a" OR b*')).toBe('"a" "b"*');
		expect(ftsQuery('NEAR(x y)')).toBe('"x" "y"*');
		expect(ftsQuery('   ')).toBeNull();
	});
});

describe('search', () => {
	it('finds posts and people, hides removed and Mature posts from signed-out visitors', async () => {
		const live = await post('Zephyrine telescope log');
		const removed = await post('Zephyrine hidden draft');
		await env.DB.prepare("UPDATE posts SET status = 'removed' WHERE id = ?").bind(removed).run();
		const mature = await post('Zephyrine after dark');
		await env.DB.prepare('UPDATE posts SET is_mature = 1 WHERE id = ?').bind(mature).run();

		const top = await (await call('GET', '/search?q=zephyr')).data();
		const ids = top.posts.map((p: { id: string }) => p.id);
		expect(ids).toContain(live);
		expect(ids).not.toContain(removed);
		expect(ids).not.toContain(mature);

		const people = await (
			await call('GET', '/search?type=people&q=' + author.handle.slice(0, 8))
		).data();
		expect(people.people.some((p: { handle: string }) => p.handle === author.handle)).toBe(true);
		const res = await call('GET', '/search?type=posts&q=zephyrine');
		expect(Number(res.headers.get('x-rows-read'))).toBeLessThan(200);
	});

	it('pages a type tab newest first with a keyset cursor', async () => {
		for (let i = 0; i < 27; i++) await post(`Quokkaflux entry ${i}`);
		const first = await (await call('GET', '/search?type=posts&q=quokkaflux')).data();
		expect(first.posts).toHaveLength(25);
		expect(first.cursor).toMatch(/^\d+$/);
		const second = await (
			await call('GET', `/search?type=posts&q=quokkaflux&cursor=${first.cursor}`)
		).data();
		expect(second.posts).toHaveLength(2);
		expect(second.cursor).toBeNull();
	});

	it('returns an empty result for no matches and rejects unknown types', async () => {
		const none = await (await call('GET', '/search?q=nothingmatchesthis')).data();
		expect(none.posts.concat(none.builds, none.people)).toHaveLength(0);
		expect((await call('GET', '/search?q=x&type=bogus')).status).toBe(400);
	});

	it('suggests people after 2 characters', async () => {
		const res = await (await call('GET', '/search/suggest?q=' + author.handle.slice(0, 6))).data();
		expect(res.people.some((p: { handle: string }) => p.handle === author.handle)).toBe(true);
		expect(await (await call('GET', '/search/suggest?q=a')).data()).toEqual({
			people: [],
			builds: []
		});
	});
});

describe('right rail', () => {
	it('is for members only and stays cheap', async () => {
		expect((await call('GET', '/rail')).status).toBe(401);
		const res = await call('GET', '/rail', { cookie: author.cookie });
		expect(res.status).toBe(200);
		const { cards } = await res.data();
		expect(cards.length).toBeGreaterThan(0);
		expect(cards.length).toBeLessThanOrEqual(3);
		expect(Number(res.headers.get('x-rows-read'))).toBeLessThan(1000);
	});

	it('picks a different mix per visit without repeating a card', () => {
		const seq = [0.1, 0.9, 0.5, 0.3];
		let i = 0;
		const a = pickCards(['tip', 'ship_friday', 'people', 'trending', 'news'], () => seq[i++ % 4]!);
		expect(new Set(a).size).toBe(a.length);
		const b = pickCards(['tip', 'ship_friday', 'people', 'trending', 'news'], () => 0.99);
		expect(a).not.toEqual(b);
	});

	it('gives teens no interest-based people suggestions', async () => {
		const teen = await createUser(env, { ageBand: '14-17' });
		for (let n = 0; n < 6; n++) {
			const { cards } = await (await call('GET', '/rail', { cookie: teen.cookie })).data();
			expect(cards.some((c: { kind: string }) => c.kind === 'people')).toBe(false);
		}
	});
});
