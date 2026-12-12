// Feeds: keyset pagination and the rows_read budget (Phase 2 bar: under 100 per feed page).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ulid } from '#lib/shared/ulid.ts';
import { createTestEnv, type TestEnv } from '../helpers/env.ts';
import { createUser, type Fixture } from '../helpers/fixtures.ts';
import { apiClient, type Call } from '../helpers/api.ts';

let env: TestEnv;
let dispose: () => Promise<void>;
let api: Call;
let reader: Fixture;
const FLAIRS = ['engineering', 'design', 'discussion', 'ask', 'ai_workflow', 'show_and_tell'];

beforeAll(async () => {
	({ env, dispose } = await createTestEnv());
	api = apiClient(env);
	const authors: Fixture[] = [];
	for (let i = 0; i < 30; i++) authors.push(await createUser(env, { isBuilder: i % 3 === 0 }));
	reader = await createUser(env);
	const now = Date.now();
	const statements: D1PreparedStatement[] = [];
	for (let i = 0; i < 600; i++) {
		const at = now - i * 7 * 60_000;
		const flair = FLAIRS[i % FLAIRS.length]!;
		const type = flair === 'discussion' ? 'discussion' : 'post';
		statements.push(
			env.DB.prepare(
				`INSERT INTO posts (id, author_id, type, title, body, body_masked, body_html, body_html_masked, flair, status,
				                    last_activity_at, created_at, hot_score, slug, listed)
				 VALUES (?, ?, ?, ?, 'Body', 'Body', '<p>Body</p>', '<p>Body</p>', ?, ?, ?, ?, ?, 'post', ?)`
			).bind(
				ulid(at),
				authors[i % authors.length]!.id,
				type,
				type === 'discussion' ? 'A question' : null,
				flair,
				i % 41 === 0 ? 'removed' : 'live',
				at,
				at,
				i % 5 === 0 ? 0 : 1000 - i,
				i % 53 === 0 ? 0 : 1
			)
		);
	}
	for (const a of authors.slice(0, 12)) {
		statements.push(
			env.DB.prepare(
				"INSERT INTO follows (follower_id, followee_type, followee_id) VALUES (?, 'user', ?)"
			).bind(reader.id, a.id)
		);
	}
	for (let i = 0; i < statements.length; i += 100) await env.DB.batch(statements.slice(i, i + 100));
});
afterAll(() => dispose());

async function page(query: string, cookie = reader.cookie) {
	const res = await api('GET', `/feed?${query}`, { cookie });
	expect(res.status).toBe(200);
	return { body: await res.data(), rowsRead: Number(res.headers.get('x-rows-read')) };
}

describe.each([
	['latest', 'tab=latest'],
	['latest with flair filters', 'tab=latest&flair=engineering,design'],
	['top today', 'tab=top&window=today'],
	['top all', 'tab=top&window=all'],
	['discussions', 'tab=discussions'],
	['following (12 people)', 'tab=following']
])('%s', (_name, query) => {
	it('returns 25 items per page with a keyset cursor, under 100 rows read per page', async () => {
		const first = await page(query);
		expect(first.body.items.length).toBeGreaterThan(0);
		expect(first.body.items.length).toBeLessThanOrEqual(25);
		expect(first.rowsRead).toBeLessThan(100);
		if (first.body.nextCursor) {
			const second = await page(`${query}&cursor=${first.body.nextCursor}`);
			expect(second.rowsRead).toBeLessThan(100);
			const ids = new Set(first.body.items.map((p: { id: string }) => p.id));
			expect(second.body.items.some((p: { id: string }) => ids.has(p.id))).toBe(false);
		}
	});
});

async function twoPages(query: string) {
	const a = await page(query);
	const b = a.body.nextCursor
		? await page(`${query}&cursor=${a.body.nextCursor}`)
		: { body: { items: [] }, rowsRead: 0 };
	console.info(`rows_read ${query}: page 1 = ${a.rowsRead}, page 2 = ${b.rowsRead}`);
	return [...a.body.items, ...b.body.items].map((p: { id: string }) => p.id);
}

describe('merged ranges match a full sort', () => {
	it("following equals the followed members' posts, newest first, across pages", async () => {
		const expected = await env.DB.prepare(
			`SELECT p.id FROM posts p JOIN follows f ON f.followee_id = p.author_id AND f.follower_id = ? AND f.followee_type = 'user'
			  WHERE p.status = 'live' AND p.listed = 1 ORDER BY p.created_at DESC, p.seq DESC LIMIT 50`
		)
			.bind(reader.id)
			.all<{ id: string }>();
		expect(await twoPages('tab=following')).toEqual(expected.results.map((r) => r.id));
	});

	it('two flairs equal a full sort across pages', async () => {
		const expected = await env.DB.prepare(
			`SELECT id FROM posts WHERE status = 'live' AND listed = 1 AND flair IN ('engineering', 'design')
			  ORDER BY created_at DESC, seq DESC LIMIT 50`
		).all<{ id: string }>();
		expect(await twoPages('tab=latest&flair=engineering,design')).toEqual(
			expected.results.map((r) => r.id)
		);
	});

	it('latest equals a full sort across pages', async () => {
		const expected = await env.DB.prepare(
			`SELECT id FROM posts WHERE status = 'live' AND listed = 1 ORDER BY created_at DESC, seq DESC LIMIT 50`
		).all<{ id: string }>();
		expect(await twoPages('tab=latest')).toEqual(expected.results.map((r) => r.id));
	});
});

describe('feed contents', () => {
	it('never shows removed or unlisted posts and keeps newest first', async () => {
		const { body } = await page('tab=latest');
		const rows = await env.DB.prepare(
			`SELECT id FROM posts WHERE status = 'live' AND listed = 1 ORDER BY created_at DESC, seq DESC LIMIT 25`
		).all<{ id: string }>();
		expect(body.items.map((p: { id: string }) => p.id)).toEqual(rows.results.map((r) => r.id));
	});

	it('is readable signed out, and counts newer posts for the pill', async () => {
		const out = await page('tab=latest', '');
		expect(out.body.items).toHaveLength(25);
		expect(out.rowsRead).toBeLessThan(100);
		const since = Date.now() - 20 * 60_000;
		const pill = await (await api('GET', `/feed?tab=latest&since=${since}`)).data();
		expect(pill.newCount).toBeGreaterThanOrEqual(2);
	});
});
