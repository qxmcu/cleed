// Chat storage limits (docs/last-minute-add-ons.md, item 7): chat photos expire after 30 days
// and their files are deleted; 90-day-old messages are packed into compressed blocks that
// stay readable in order.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { apiClient, type Call } from '../helpers/api.ts';
import { createTestEnv, type TestEnv } from '../helpers/env.ts';
import { count, createUser, type Fixture } from '../helpers/fixtures.ts';
import { compactDms, pruneDmMedia } from '#lib/server/dm/storage.ts';

let env: TestEnv;
let dispose: () => Promise<void>;
let call: Call;
const stored = new Map<string, Uint8Array>();
const DAY = 86_400_000;

beforeAll(async () => {
	const DM_ROOM = {
		idFromName: (name: string) => name,
		get: () => ({ publish: async () => 1, kick: async () => {}, ticket: async () => {} })
	};
	const r2 = {
		put: async (k: string, v: Uint8Array) => void stored.set(k, v),
		delete: async (keys: string | string[]) => {
			for (const k of [keys].flat()) stored.delete(k);
		}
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

function png(seed: number) {
	const b = new Uint8Array(40);
	b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
	b.set([0, 0, 0, 16, 0, 0, 0, 16], 16);
	b[39] = seed;
	return b;
}
async function member() {
	const u = await createUser(env);
	await call('POST', '/dm/terms', { cookie: u.cookie, body: { agree: true } });
	return u;
}
async function chat(a: Fixture, b: Fixture) {
	await call('POST', '/follow', { cookie: b.cookie, body: { type: 'user', id: a.id } });
	const { id } = await (
		await call('POST', '/dm', { cookie: a.cookie, body: { to: b.handle, text: 'first' } })
	).data();
	await call('POST', `/dm/${id}/accept`, { cookie: b.cookie });
	return id as string;
}
const upload = async (u: Fixture, bytes: Uint8Array, purpose = 'dm') =>
	(
		await call('POST', `/upload${purpose ? `?purpose=${purpose}` : ''}`, {
			cookie: u.cookie,
			raw: bytes as BodyInit,
			headers: { 'content-length': String(bytes.length) }
		})
	).data();

describe('chat photos', () => {
	it('chat uploads can’t be reused publicly, and expire after 30 days', async () => {
		const a = await member();
		const b = await member();
		const id = await chat(a, b);
		const { key } = await upload(a, png(1));
		expect(await count(env, 'media', "sha256 = ? AND scope = 'dm'", key)).toBe(1);
		const sent = await call('POST', `/dm/${id}/messages`, {
			cookie: a.cookie,
			body: { text: '', image: { sha: key, alt: 'A circuit board' } }
		});
		expect(sent.status).toBe(201);
		// Not usable in a comment (public page).
		const pid = (await env.DB.prepare('SELECT id FROM posts LIMIT 1').first<{ id: string }>())?.id;
		if (pid) {
			const res = await call('POST', `/posts/${pid}/comments`, {
				cookie: a.cookie,
				body: { body: 'x', media: { key, alt: 'x' }, contentAck: true }
			});
			expect((await res.data()).error.code).toBe('comment_media');
		}
		expect(stored.size).toBeGreaterThan(0);
		const out = await pruneDmMedia(env, Date.now() + 31 * DAY);
		expect(out).toMatchObject({ dmMediaExpired: 1, dmMediaDeleted: 1 });
		expect(await count(env, 'media', 'sha256 = ?', key)).toBe(0);
		expect([...stored.keys()].some((k) => k.startsWith(key))).toBe(false);
		const view = await (await call('GET', `/dm/${id}`, { cookie: b.cookie })).data();
		const photo = view.messages.find((m: { kind: string }) => m.kind === 'image');
		expect(photo).toMatchObject({ image: null, expired: { alt: 'A circuit board' } });
	});

	it('re-uploading the same file publicly keeps it', async () => {
		const a = await member();
		const { key } = await upload(a, png(2));
		await upload(a, png(2), '');
		expect(await count(env, 'media', "sha256 = ? AND scope = 'public'", key)).toBe(1);
	});
});

describe('old chat compaction', () => {
	it('packs 90-day-old messages into a block that still reads in order', async () => {
		const a = await member();
		const b = await member();
		const id = await chat(a, b);
		for (let i = 1; i <= 30; i++)
			await call('POST', `/dm/${id}/messages`, {
				cookie: i % 2 ? a.cookie : b.cookie,
				headers: { 'cf-connecting-ip': `10.8.0.${i}` },
				body: { text: `message ${i}` }
			});
		const before = await count(env, 'dm_messages', 'conversation_id = ?', id);
		// Run until this conversation is packed (other tests' chats may be older).
		for (let i = 0; i < 10; i++) {
			await compactDms(env, Date.now() + 91 * DAY);
			if ((await count(env, 'dm_messages', 'conversation_id = ?', id)) === 0) break;
		}
		expect(await count(env, 'dm_messages', 'conversation_id = ?', id)).toBe(0);
		expect(await count(env, 'dm_archives', 'conversation_id = ?', id)).toBe(1);
		const page = await (await call('GET', `/dm/${id}`, { cookie: b.cookie })).data();
		const texts = page.messages.map((m: { text: string }) => m.text);
		expect(texts).toHaveLength(before);
		expect(texts[0]).toBe('first');
		expect(texts.at(-1)).toBe('message 30');
		expect(page.messages.every((m: { archived: boolean }) => m.archived)).toBe(true);
		// New messages after the archive come after it.
		await call('POST', `/dm/${id}/messages`, { cookie: a.cookie, body: { text: 'fresh' } });
		const again = await (await call('GET', `/dm/${id}`, { cookie: a.cookie })).data();
		expect(again.messages.at(-1).text).toBe('fresh');
		expect(again.messages.at(-2).text).toBe('message 30');
	});
});

// Last, so its extra conversations don't change which chats the compaction test packs first.
describe('fresh chat photo links', () => {
	it('members get fresh signed links for photos in their chat; others get nothing', async () => {
		const a = await member();
		const b = await member();
		const id = await chat(a, b);
		const { key } = await upload(a, png(41));
		await call('POST', `/dm/${id}/messages`, {
			cookie: a.cookie,
			body: { text: '', image: { sha: key, alt: 'A desk' } }
		});
		const fresh = await call('GET', `/dm/${id}/media?sha=${key}&sha=${'f'.repeat(64)}&sha=nope`, {
			cookie: b.cookie
		});
		expect(fresh.status).toBe(200);
		const { urls } = await fresh.data();
		expect(Object.keys(urls)).toEqual([key]);
		expect(urls[key]).toMatch(
			new RegExp(`^https://media\\.example\\.test/dm/${key}\\.png\\?e=\\d+&s=[\\w-]+$`)
		);
		// Someone outside the conversation can't get a link, even knowing the image's hash.
		const outsider = await member();
		expect(
			(await call('GET', `/dm/${id}/media?sha=${key}`, { cookie: outsider.cookie })).status
		).toBe(404);
		// A photo from another conversation isn't signed through this one.
		const c = await member();
		const other = await chat(a, c);
		const { key: elsewhere } = await upload(a, png(42));
		await call('POST', `/dm/${other}/messages`, {
			cookie: a.cookie,
			body: { text: '', image: { sha: elsewhere, alt: 'Elsewhere' } }
		});
		const cross = await (
			await call('GET', `/dm/${id}/media?sha=${elsewhere}`, { cookie: b.cookie })
		).data();
		expect(cross.urls).toEqual({});
	});
});
