// GIPHY in the GIF picker (docs/last-minute-add-ons.md, items 8–9): search runs on the server,
// under-18s and chats with under-18s get G-rated GIFs only, and the rating is checked again
// when a GIF is posted. Works without R2 uploads.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { apiClient, type Call } from '../helpers/api.ts';
import { createTestEnv, type TestEnv } from '../helpers/env.ts';
import { createUser, type Fixture } from '../helpers/fixtures.ts';
import { ulid } from '#lib/shared/ulid.ts';

let env: TestEnv;
let dispose: () => Promise<void>;
let call: Call;

beforeAll(async () => {
	const DM_ROOM = {
		idFromName: (name: string) => name,
		get: () => ({ publish: async () => 1, kick: async () => {}, ticket: async () => {} })
	};
	({ env, dispose } = await createTestEnv({
		DM_ROOM: DM_ROOM as unknown as Env['DM_ROOM'],
		DM_SOCKET_ORIGIN: 'ws://localhost:8790',
		GIPHY_API_KEY: 'test-key'
	}));
	call = apiClient(env);
});
afterAll(() => dispose());

async function post(author: Fixture) {
	const id = ulid();
	const now = Date.now();
	await env.DB.prepare(
		`INSERT INTO posts (id, author_id, type, title, body, body_masked, body_html, body_html_masked, flair, last_activity_at, created_at, slug)
		 VALUES (?, ?, 'post', NULL, 'Hi', 'Hi', '<p>Hi</p>', '<p>Hi</p>', 'show_and_tell', ?, ?, 'post')`
	)
		.bind(id, author.id, now, now)
		.run();
	return id;
}
const ids = (items: { key: string }[]) => items.map((i) => i.key);

describe('GIPHY search', () => {
	it('adults get up to PG-13, under-18s and teen chats G only', async () => {
		const adult = await createUser(env);
		const teen = await createUser(env, { ageBand: '14-17' });
		const a = await (await call('GET', '/gifs/giphy?q=wave', { cookie: adult.cookie })).data();
		expect(ids(a.items)).toContain('giphy:StubShip3pg13');
		expect(a.items[0].url).toMatch(/^https:\/\/media\.giphy\.com\/media\/\w+\/200w\.webp$/);
		const t = await (await call('GET', '/gifs/giphy?q=wave', { cookie: teen.cookie })).data();
		expect(ids(t.items)).not.toContain('giphy:StubShip3pg13');
		const chat = await (
			await call('GET', '/gifs/giphy?q=wave&teen=1', { cookie: adult.cookie })
		).data();
		expect(ids(chat.items)).not.toContain('giphy:StubShip3pg13');
		expect((await call('GET', '/gifs/giphy?q=wave', {})).status).toBe(401);
	});
});

describe('GIPHY GIFs in comments and chats', () => {
	it('comments: checked again on posting, by the author’s age', async () => {
		const author = await createUser(env);
		const adult = await createUser(env);
		const teen = await createUser(env, { ageBand: '14-17' });
		const p = await post(author);
		const send = (u: Fixture, key: string) =>
			call('POST', `/posts/${p}/comments`, {
				cookie: u.cookie,
				body: { body: '', media: { key }, contentAck: true }
			});
		expect((await send(adult, 'giphy:StubShip3pg13')).status).toBe(201);
		expect((await (await send(teen, 'giphy:StubShip3pg13')).data()).error.code).toBe('gif_rating');
		expect((await (await send(adult, 'giphy:Missing123')).data()).error.code).toBe(
			'gif_unavailable'
		);
		expect((await send(teen, 'giphy:StubWave1')).status).toBe(201);
		const page = await (await call('GET', `/posts/${p}/comments`, { cookie: adult.cookie })).data();
		expect(page.items.map((c: { media: { url: string } | null }) => c.media?.url)).toEqual(
			expect.arrayContaining(['https://media.giphy.com/media/StubWave1/200w.webp'])
		);
	});

	it('chats: GIPHY works without uploads; G only with under-18s', async () => {
		const t1 = await createUser(env, { ageBand: '14-17' });
		const t2 = await createUser(env, { ageBand: '14-17' });
		for (const u of [t1, t2])
			await call('POST', '/dm/terms', { cookie: u.cookie, body: { agree: true } });
		await call('POST', '/follow', { cookie: t1.cookie, body: { type: 'user', id: t2.id } });
		await call('POST', '/follow', { cookie: t2.cookie, body: { type: 'user', id: t1.id } });
		const { id } = await (
			await call('POST', '/dm', { cookie: t1.cookie, body: { to: t2.handle, text: 'hey' } })
		).data();
		await call('POST', `/dm/${id}/accept`, { cookie: t2.cookie });
		const view = await (await call('GET', `/dm/${id}`, { cookie: t1.cookie })).data();
		expect(view.conversation.allows).toMatchObject({ gifs: true, giphy: true, photos: false });
		const bad = await call('POST', `/dm/${id}/messages`, {
			cookie: t1.cookie,
			body: { text: '', gif: { sha: 'giphy:StubShip3pg13' } }
		});
		expect((await bad.data()).error.code).toBe('gif_rating');
		const ok = await call('POST', `/dm/${id}/messages`, {
			cookie: t1.cookie,
			body: { text: '', gif: { sha: 'giphy:StubWave1' } }
		});
		expect(ok.status).toBe(201);
		expect((await ok.data()).image).toMatchObject({
			url: 'https://media.giphy.com/media/StubWave1/200w.webp',
			alt: 'Stub StubWave1',
			gif: true
		});
	});
});
