// Photos and GIFs in comments and chats (docs/last-minute-add-ons.md, items 8–9): GIF uploads
// only through ?kind=gif, the admin-curated Cleed GIF set, comment media with alt text, and
// the chat rule that under-18 chats take GIFs from the Cleed set only.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { apiClient, type Call } from '../helpers/api.ts';
import { createTestEnv, type TestEnv } from '../helpers/env.ts';
import { count, createUser, type Fixture } from '../helpers/fixtures.ts';
import { ulid } from '#lib/shared/ulid.ts';

let env: TestEnv;
let dispose: () => Promise<void>;
let call: Call;
const stored = new Map<string, Uint8Array>();

beforeAll(async () => {
	const DM_ROOM = {
		idFromName: (name: string) => name,
		get: () => ({ publish: async () => 1, kick: async () => {}, ticket: async () => {} })
	};
	const r2 = {
		put: async (k: string, v: Uint8Array) => void stored.set(k, v),
		delete: async (k: string) => void stored.delete(k)
	} as unknown as R2Bucket;
	({ env, dispose } = await createTestEnv({
		DM_ROOM: DM_ROOM as unknown as Env['DM_ROOM'],
		DM_SOCKET_ORIGIN: 'ws://localhost:8790',
		UPLOADS_ENABLED: 'true',
		MEDIA: r2,
		MEDIA_ORIGIN: 'https://media.example.test'
	}));
	call = apiClient(env);
});
afterAll(() => dispose());

let seed = 1;
/** A tiny GIF header (the sniffer reads the signature and the logical screen size). */
function gif(w: number, h: number) {
	const b = new Uint8Array(40);
	b.set(new TextEncoder().encode('GIF89a'));
	b[6] = w & 255;
	b[7] = w >> 8;
	b[8] = h & 255;
	b[9] = h >> 8;
	b[39] = seed++; // a different hash each time
	return b;
}
const upload = (u: Fixture, bytes: Uint8Array, kind = '') =>
	call('POST', '/upload' + (kind ? `?kind=${kind}` : ''), {
		cookie: u.cookie,
		raw: bytes as BodyInit,
		headers: { 'content-length': String(bytes.length) }
	});

async function insertPost(author: Fixture) {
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

async function member(opts: Parameters<typeof createUser>[1] = {}) {
	const u = await createUser(env, opts);
	await call('POST', '/dm/terms', { cookie: u.cookie, body: { agree: true } });
	return u;
}

describe('the GIF set', () => {
	it('takes GIF uploads only with kind=gif', async () => {
		const u = await createUser(env);
		expect((await (await upload(u, gif(8, 8))).data()).error.code).toBe('unsupported_type');
		const ok = await upload(u, gif(8, 8), 'gif');
		expect(ok.status).toBe(201);
		const { key } = await ok.data();
		expect(stored.has(`${key}.gif`)).toBe(true);
	});

	it('admins add and remove GIFs; members list and search them', async () => {
		const admin = await createUser(env, { role: 'admin' });
		const u = await createUser(env);
		const { key } = await (await upload(admin, gif(16, 16), 'gif')).data();
		const byMember = await call('POST', '/admin/gifs', {
			cookie: u.cookie,
			body: { key, title: 'Ship it' }
		});
		expect(byMember.status).toBe(403);
		expect(
			(await call('POST', '/admin/gifs', { cookie: admin.cookie, body: { key, title: '' } })).status
		).toBe(400);
		const add = await call('POST', '/admin/gifs', {
			cookie: admin.cookie,
			body: { key, title: 'Ship it', tags: 'launch, celebrate' }
		});
		expect(add.status).toBe(201);
		const list = await (await call('GET', '/gifs?q=launch', { cookie: u.cookie })).data();
		expect(list.items.map((g: { key: string }) => g.key)).toContain(key);
		expect(list.items[0].url).toMatch(/^https:\/\/media\.example\.test\/[a-f0-9]{64}\.gif$/);
		const none = await (await call('GET', '/gifs?q=zzzz', { cookie: u.cookie })).data();
		expect(none.items).toHaveLength(0);
		expect((await call('GET', '/gifs', {})).status).toBe(401);
		await call('DELETE', `/admin/gifs/${key}`, { cookie: admin.cookie });
		const after = await (await call('GET', '/gifs?q=launch', { cookie: u.cookie })).data();
		expect(after.items.map((g: { key: string }) => g.key)).not.toContain(key);
	});
});

describe('comment media', () => {
	it('attaches a GIF from the set or an own photo with alt text', async () => {
		const admin = await createUser(env, { role: 'admin' });
		const author = await createUser(env);
		const u = await createUser(env);
		const other = await createUser(env);
		const post = await insertPost(author);
		const { key: libKey } = await (await upload(admin, gif(20, 20), 'gif')).data();
		await call('POST', '/admin/gifs', {
			cookie: admin.cookie,
			body: { key: libKey, title: 'Nice' }
		});

		const withGif = await call('POST', `/posts/${post}/comments`, {
			cookie: u.cookie,
			body: { body: '', media: { key: libKey }, contentAck: true }
		});
		expect(withGif.status).toBe(201);

		const { key: own } = await (await upload(u, gif(10, 10), 'gif')).data();
		const noAlt = await call('POST', `/posts/${post}/comments`, {
			cookie: u.cookie,
			body: { body: 'look', media: { key: own } }
		});
		expect((await noAlt.data()).error.code).toBe('alt_required');
		const stolen = await call('POST', `/posts/${post}/comments`, {
			cookie: other.cookie,
			body: { body: 'mine now', media: { key: own, alt: 'x' } }
		});
		expect((await stolen.data()).error.code).toBe('comment_media');
		const withAlt = await call('POST', `/posts/${post}/comments`, {
			cookie: u.cookie,
			body: { body: 'look', media: { key: own, alt: 'A spinning robot' } }
		});
		expect(withAlt.status).toBe(201);
		expect(await count(env, 'comments', 'post_id = ? AND media IS NOT NULL', post)).toBe(2);

		const page = await (await call('GET', `/posts/${post}/comments`, { cookie: u.cookie })).data();
		const media = page.items.map((c: { media: { alt: string; kind: string } | null }) => c.media);
		expect(media).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ alt: 'Nice', kind: 'gif' }),
				expect.objectContaining({ alt: 'A spinning robot', kind: 'gif' })
			])
		);
	});
});

describe('GIFs in chats', () => {
	async function teenChat() {
		const t1 = await member({ ageBand: '14-17' });
		const t2 = await member({ ageBand: '14-17' });
		await call('POST', '/follow', { cookie: t1.cookie, body: { type: 'user', id: t2.id } });
		await call('POST', '/follow', { cookie: t2.cookie, body: { type: 'user', id: t1.id } });
		const { id } = await (
			await call('POST', '/dm', { cookie: t1.cookie, body: { to: t2.handle, text: 'hey' } })
		).data();
		await call('POST', `/dm/${id}/accept`, { cookie: t2.cookie });
		return { t1, t2, id: id as string };
	}

	it('under-18 chats take GIFs from the Cleed set only', async () => {
		const admin = await createUser(env, { role: 'admin' });
		const { key: libKey } = await (await upload(admin, gif(12, 12), 'gif')).data();
		await call('POST', '/admin/gifs', {
			cookie: admin.cookie,
			body: { key: libKey, title: 'Wave' }
		});
		const { t1, id } = await teenChat();
		const view = await (await call('GET', `/dm/${id}`, { cookie: t1.cookie })).data();
		expect(view.conversation.allows).toMatchObject({ photos: false, gifs: true });

		const { key: own } = await (await upload(t1, gif(9, 9), 'gif')).data();
		const ownGif = await call('POST', `/dm/${id}/messages`, {
			cookie: t1.cookie,
			body: { text: '', gif: { sha: own } }
		});
		expect((await ownGif.data()).error.code).toBe('dm_gif_library_only');
		const lib = await call('POST', `/dm/${id}/messages`, {
			cookie: t1.cookie,
			body: { text: '', gif: { sha: libKey } }
		});
		expect(lib.status).toBe(201);
	});

	it('adult chats also take the sender’s own GIFs', async () => {
		const a = await member();
		const b = await member();
		await call('POST', '/follow', { cookie: b.cookie, body: { type: 'user', id: a.id } });
		const { id } = await (
			await call('POST', '/dm', { cookie: a.cookie, body: { to: b.handle, text: 'hi' } })
		).data();
		await call('POST', `/dm/${id}/accept`, { cookie: b.cookie });
		const { key: own } = await (await upload(a, gif(9, 9), 'gif')).data();
		const res = await call('POST', `/dm/${id}/messages`, {
			cookie: a.cookie,
			body: { text: '', gif: { sha: own } }
		});
		expect(res.status).toBe(201);
		const { key: bs } = await (await upload(b, gif(9, 9), 'gif')).data();
		const notMine = await call('POST', `/dm/${id}/messages`, {
			cookie: a.cookie,
			body: { text: '', gif: { sha: bs } }
		});
		expect((await notMine.data()).error.code).toBe('dm_media');
	});
});
