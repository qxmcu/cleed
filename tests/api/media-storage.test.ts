// Images on Backblaze B2 (src/lib/server/media): uploads through the S3-compatible API with
// SigV4, the cache-first media host, chat links signed per viewer, the free-tier guards (per-member
// limits, 8 GB pause, pause on a Backblaze cap) and deletion of files nothing uses any more.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { apiClient, type Call } from '../helpers/api.ts';
import { createTestEnv, settle, STUB_ORIGIN, type TestEnv } from '../helpers/env.ts';
import { count, createUser, type Fixture } from '../helpers/fixtures.ts';
import { mediaPath, serveMedia, signedDmMediaUrl } from '#lib/server/media/serve.ts';
import { drainMediaTrash } from '#lib/server/media/release.ts';
import {
	DAILY_UPLOADS,
	KEYS,
	STORAGE_PAUSE_BYTES,
	TOTAL_UPLOADS_BY_RANK,
	utcDay
} from '#lib/server/media/usage.ts';
import { wipeStatements } from '#lib/server/account.ts';

const B2 = {
	B2_KEY_ID: 'test-key-id',
	B2_APP_KEY: 'test-app-key',
	B2_BUCKET: 'cleed-media',
	B2_ENDPOINT: 's3.stub-1.backblazeb2.com',
	B2_REGION: 'stub-1',
	UPLOADS_ENABLED: 'true',
	MEDIA_ORIGIN: 'https://media.example.test'
};

let env: TestEnv;
let dispose: () => Promise<void>;
let call: Call;

beforeAll(async () => {
	({ env, dispose } = await createTestEnv(B2 as Partial<Env>));
	call = apiClient(env);
});
afterAll(() => dispose());

let seed = 0;
/** A distinct, valid PNG header of w×h (only the header is ever read). */
function png(w = 64, h = 64) {
	seed += 1;
	const b = new Uint8Array(40);
	b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
	new DataView(b.buffer).setUint32(16, w);
	new DataView(b.buffer).setUint32(20, h);
	new DataView(b.buffer).setUint32(36, seed);
	return b;
}

async function upload(u: Fixture, bytes = png(), e: TestEnv = env, query = '') {
	const res = await apiClient(e)('POST', `/upload${query}`, {
		cookie: u.cookie,
		raw: bytes as BodyInit,
		headers: { 'content-length': String(bytes.length) }
	});
	return { res, body: await res.data() };
}

async function b2Has(key: string) {
	const r = await fetch(`${STUB_ORIGIN}/__b2?key=${encodeURIComponent(key)}`);
	return ((await r.json()) as { exists: boolean }).exists;
}

const counter = async (key: string) =>
	(await env.DB.prepare('SELECT value FROM counters WHERE key = ?')
		.bind(key)
		.first<number>('value')) ?? 0;

/** A Cache API stand-in (the real one exists only inside workerd). */
function memoryCache() {
	const m = new Map<string, Response>();
	return {
		store: m,
		cache: {
			async match(req: Request) {
				return m.get(req.url)?.clone();
			},
			async put(req: Request, res: Response) {
				m.set(req.url, res.clone());
			},
			async delete(req: Request) {
				return m.delete(req.url);
			}
		} as unknown as Cache
	};
}

const media = (path: string) => new Request(`https://media.example.test${path}`);

describe('uploads to B2', () => {
	it('stores the file with a signed PUT and counts bytes, files and calls', async () => {
		const u = await createUser(env);
		const bytesBefore = await counter(KEYS.bytes);
		const callsBefore = await counter(KEYS.calls(utcDay()));
		const { res, body } = await upload(u);
		expect(res.status).toBe(201);
		expect(await b2Has(`cleed-media/${body.key}.png`)).toBe(true);
		expect(await counter(KEYS.bytes)).toBe(bytesBefore + 40);
		expect(await counter(KEYS.calls(utcDay()))).toBe(callsBefore + 1);
		expect(await count(env, 'media_uploads', 'sha256 = ? AND user_id = ?', body.key, u.id)).toBe(1);
	});

	it('the same bytes from a second member are stored once and linked to both', async () => {
		const a = await createUser(env);
		const b = await createUser(env);
		const bytes = png();
		const first = await upload(a, bytes);
		const calls = await counter(KEYS.calls(utcDay()));
		const second = await upload(b, bytes);
		expect(second.body.key).toBe(first.body.key);
		expect(await counter(KEYS.calls(utcDay()))).toBe(calls);
		expect(await count(env, 'media_uploads', 'sha256 = ?', first.body.key)).toBe(2);
	});

	it('keeps the daily per-member limit (admins are exempt)', async () => {
		const u = await createUser(env);
		await env.DB.prepare('INSERT INTO counters (key, value) VALUES (?, ?)')
			.bind(KEYS.uploads(u.id, utcDay()), DAILY_UPLOADS)
			.run();
		const { res, body } = await upload(u);
		expect(res.status).toBe(429);
		expect(body.error.code).toBe('upload_limit_daily');
		const admin = await createUser(env, { role: 'admin' });
		await env.DB.prepare('INSERT INTO counters (key, value) VALUES (?, ?)')
			.bind(KEYS.uploads(admin.id, utcDay()), DAILY_UPLOADS)
			.run();
		expect((await upload(admin)).res.status).toBe(201);
	});

	it('the total limit grows with Craft rank', async () => {
		expect(TOTAL_UPLOADS_BY_RANK).toEqual({
			apprentice: 300,
			maker: 600,
			craftsperson: 1000,
			master: 1500
		});
		const u = await createUser(env);
		// 300 linked uploads (rows only; the limit counts links, not files).
		await env.DB.prepare(
			`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 300)
			 INSERT INTO media_uploads (sha256, user_id, created_at)
			 SELECT printf('%064x', i + 7000000), ?, 0 FROM n`
		)
			.bind(u.id)
			.run();
		const { res, body } = await upload(u);
		expect(res.status).toBe(429);
		expect(body.error.code).toBe('upload_limit_total');
		await env.DB.prepare("UPDATE users SET craft_rank = 'maker' WHERE id = ?").bind(u.id).run();
		expect((await upload(u)).res.status).toBe(201);
	});

	it('pauses uploads with a friendly message above 8 GB stored', async () => {
		const u = await createUser(env);
		const before = await counter(KEYS.bytes);
		await env.DB.prepare('UPDATE counters SET value = ? WHERE key = ?')
			.bind(STORAGE_PAUSE_BYTES, KEYS.bytes)
			.run();
		const { res, body } = await upload(u);
		expect(res.status).toBe(503);
		expect(body.error.code).toBe('uploads_paused');
		await env.DB.prepare('UPDATE counters SET value = ? WHERE key = ?')
			.bind(before, KEYS.bytes)
			.run();
	});

	it('a Backblaze cap pauses uploads for the rest of the day, without breaking anything else', async () => {
		const scratch = await createTestEnv({ ...B2, B2_BUCKET: 'capped' } as Partial<Env>);
		try {
			const u = await createUser(scratch.env);
			const first = await upload(u, png(), scratch.env);
			expect(first.res.status).toBe(503);
			expect(first.body.error.code).toBe('uploads_paused');
			const paused = await scratch.env.DB.prepare('SELECT value FROM counters WHERE key = ?')
				.bind(KEYS.paused(utcDay()))
				.first<number>('value');
			expect(paused).toBe(1);
			// Paused before any call to Backblaze.
			const calls = await scratch.env.DB.prepare('SELECT value FROM counters WHERE key = ?')
				.bind(KEYS.calls(utcDay()))
				.first<number>('value');
			expect((await upload(u, png(), scratch.env)).body.error.code).toBe('uploads_paused');
			expect(
				await scratch.env.DB.prepare('SELECT value FROM counters WHERE key = ?')
					.bind(KEYS.calls(utcDay()))
					.first<number>('value')
			).toBe(calls);
			// Reading still works for everything that isn't an image.
			const health = await apiClient(scratch.env)('GET', '/health');
			expect(health.status).toBe(200);
		} finally {
			await scratch.dispose();
		}
	});
});

describe('media host', () => {
	it('serves public images cache-first with immutable caching, nosniff and no cookies', async () => {
		const u = await createUser(env);
		const { body } = await upload(u);
		const { cache, store } = memoryCache();
		const waits: Promise<unknown>[] = [];
		const wait = (p: Promise<unknown>) => void waits.push(p);
		const calls = await counter(KEYS.calls(utcDay()));
		const first = await serveMedia(env, media(`/${body.key}.png`), wait, { cache });
		await Promise.all(waits);
		expect(first.status).toBe(200);
		expect(first.headers.get('content-type')).toBe('image/png');
		expect(first.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
		expect(first.headers.get('x-content-type-options')).toBe('nosniff');
		expect(first.headers.get('set-cookie')).toBeNull();
		expect(new Uint8Array(await first.arrayBuffer()).byteLength).toBe(40);
		expect(store.size).toBe(1);
		expect(await counter(KEYS.calls(utcDay()))).toBe(calls + 1);
		// The key without its extension works too; a hit costs no Backblaze call.
		const again = await serveMedia(env, media(`/${body.key}`), wait, { cache });
		await Promise.all(waits);
		expect(again.status).toBe(200);
		expect(await counter(KEYS.calls(utcDay()))).toBe(calls + 1);
	});

	it('answers unknown keys and other paths with the placeholder', async () => {
		const res = await serveMedia(env, media(`/${'0'.repeat(64)}.png`), () => {}, { cache: null });
		expect(res.status).toBe(404);
		expect(res.headers.get('content-type')).toBe('image/svg+xml');
		expect((await serveMedia(env, media('/admin'), () => {}, { cache: null })).status).toBe(404);
		const post = new Request(`https://media.example.test/${'0'.repeat(64)}`, { method: 'POST' });
		expect((await serveMedia(env, post, () => {}, { cache: null })).status).toBe(405);
	});

	it('serves under a path on the main site (https://site.test/media/...)', async () => {
		const site = { ...env, MEDIA_ORIGIN: 'https://site.test/media' } as TestEnv;
		const u = await createUser(env);
		const { body } = await upload(u);
		const at = (p: string) => new URL(`https://site.test${p}`);
		expect(mediaPath(site, at(`/media/${body.key}.png`))).toBe(`/${body.key}.png`);
		expect(mediaPath(site, at('/media'))).toBeNull();
		expect(mediaPath(site, at('/mediaX/abc'))).toBeNull();
		expect(mediaPath(site, at('/about'))).toBeNull();
		expect(mediaPath(site, new URL(`https://other.test/media/${body.key}`))).toBeNull();
		const res = await serveMedia(site, new Request(at(`/media/${body.key}.png`)), () => {}, {
			cache: null
		});
		expect(res.status).toBe(200);
		expect(res.headers.get('content-type')).toBe('image/png');
		expect(res.headers.get('content-disposition')).toBe('inline');
		expect(res.headers.get('x-content-type-options')).toBe('nosniff');
		expect(res.headers.get('content-security-policy')).toMatch(/^default-src 'none'/);
		expect(res.headers.get('set-cookie')).toBeNull();
		// Chat links are signed for the path origin too.
		const dmKey = (await upload(u, png(), env, '?purpose=dm')).body.key;
		const link = (await signedDmMediaUrl(site, `${dmKey}.png`))!;
		expect(link).toMatch(new RegExp(`^https://site\\.test/media/dm/${dmKey}\\.png\\?e=`));
		expect((await serveMedia(site, new Request(link), () => {}, { cache: null })).status).toBe(200);
		// The main site's robots.txt is not answered by the media handler.
		expect(mediaPath(site, at('/robots.txt'))).toBeNull();
	});

	it('chat images need a signed link and are cached privately', async () => {
		const u = await createUser(env);
		const { body } = await upload(u, png(), env, '?purpose=dm');
		// Never on the public path.
		const pub = await serveMedia(env, media(`/${body.key}.png`), () => {}, { cache: null });
		expect(pub.status).toBe(404);
		expect(
			(await serveMedia(env, media(`/dm/${body.key}.png`), () => {}, { cache: null })).status
		).toBe(403);
		const url = (await signedDmMediaUrl(env, `${body.key}.png`))!;
		const tampered = url.replace(/s=[^&]+/, 's=AAAAAAAAAAAAAAAAAAAAAA');
		expect((await serveMedia(env, new Request(tampered), () => {}, { cache: null })).status).toBe(
			403
		);
		const ok = await serveMedia(env, new Request(url), () => {}, { cache: null });
		expect(ok.status).toBe(200);
		expect(ok.headers.get('cache-control')).toBe('private, max-age=3600');
		// Expired links stop working.
		const later = await serveMedia(env, new Request(url), () => {}, {
			cache: null,
			now: Date.now() + 3 * 3_600_000
		});
		expect(later.status).toBe(403);
	});

	it('a Backblaze failure shows the calm placeholder, not an error page', async () => {
		const u = await createUser(env);
		const { body } = await upload(u);
		const broken = { ...env, B2_BUCKET: 'broken' } as TestEnv;
		const res = await serveMedia(broken, media(`/${body.key}.png`), () => {}, { cache: null });
		expect(res.status).toBe(503);
		expect(res.headers.get('content-type')).toBe('image/svg+xml');
		expect(res.headers.get('cache-control')).toBe('no-store');
	});
});

let posts = 0;
async function postWithImage(u: Fixture, key: string) {
	const res = await call('POST', '/posts', {
		cookie: u.cookie,
		body: {
			type: 'post',
			title: 'A picture',
			body: `A post with a picture in it, number ${++posts}.`,
			flair: 'ask',
			contentAck: true,
			images: [{ key, alt: 'A small square', ai: false }]
		}
	});
	expect(res.status).toBe(201);
	await settle(env);
	return (await res.data()).id as string;
}

describe('deleting', () => {
	it('deleting a post deletes its image from B2 and the cache once nothing else uses it', async () => {
		const u = await createUser(env);
		const { body } = await upload(u);
		const id = await postWithImage(u, body.key);
		const bytes = await counter(KEYS.bytes);
		expect((await call('DELETE', `/posts/${id}`, { cookie: u.cookie })).status).toBe(200);
		expect(await count(env, 'media', 'sha256 = ?', body.key)).toBe(0);
		expect(await count(env, 'media_trash', 'sha256 = ?', body.key)).toBe(1);
		expect(await counter(KEYS.bytes)).toBe(bytes - 40);
		const { cache, store } = memoryCache();
		store.set(`https://media.example.test/__cache/pub/${body.key}`, new Response('x'));
		globalThis.caches = { default: cache } as unknown as CacheStorage;
		try {
			const out = await drainMediaTrash(env, 50);
			expect(out.mediaDeleted).toBeGreaterThanOrEqual(1);
		} finally {
			delete (globalThis as { caches?: unknown }).caches;
		}
		expect(await b2Has(`cleed-media/${body.key}.png`)).toBe(false);
		expect(store.size).toBe(0);
		expect(await count(env, 'media_trash', 'sha256 = ?', body.key)).toBe(0);
	});

	it('keeps an image another member also uploaded or still shows', async () => {
		const a = await createUser(env);
		const b = await createUser(env);
		const bytes = png();
		const { body } = await upload(a, bytes);
		await upload(b, bytes);
		const id = await postWithImage(a, body.key);
		await call('DELETE', `/posts/${id}`, { cookie: a.cookie });
		expect(await count(env, 'media', 'sha256 = ?', body.key)).toBe(1);
		// The same member's other live post keeps it too.
		const c = await createUser(env);
		const own = await upload(c);
		const p1 = await postWithImage(c, own.body.key);
		await postWithImage(c, own.body.key);
		await call('DELETE', `/posts/${p1}`, { cookie: c.cookie });
		expect(await count(env, 'media', 'sha256 = ?', own.body.key)).toBe(1);
	});

	it('uploading bytes again after a queued delete keeps the file', async () => {
		const u = await createUser(env);
		const bytes = png();
		const { body } = await upload(u, bytes);
		const id = await postWithImage(u, body.key);
		await call('DELETE', `/posts/${id}`, { cookie: u.cookie });
		expect(await count(env, 'media_trash', 'sha256 = ?', body.key)).toBe(1);
		expect((await upload(u, bytes)).res.status).toBe(201);
		expect(await count(env, 'media_trash', 'sha256 = ?', body.key)).toBe(0);
		await drainMediaTrash(env, 50);
		expect(await b2Has(`cleed-media/${body.key}.png`)).toBe(true);
	});

	it('account deletion queues the images only that member uploaded', async () => {
		const u = await createUser(env);
		const other = await createUser(env);
		const mine = await upload(u);
		const sharedBytes = png();
		const shared = await upload(u, sharedBytes);
		await upload(other, sharedBytes);
		await postWithImage(u, mine.body.key);
		await env.DB.batch(wipeStatements(env, u.id));
		expect(await count(env, 'media_trash', 'sha256 = ?', mine.body.key)).toBe(1);
		expect(await count(env, 'media', 'sha256 = ?', mine.body.key)).toBe(0);
		expect(await count(env, 'media', 'sha256 = ?', shared.body.key)).toBe(1);
	});
});

describe('avatars', () => {
	it('sets a square uploaded picture, refuses others, and deletes the replaced one', async () => {
		const u = await createUser(env);
		const wide = await upload(u, png(120, 60));
		const bad = await call('PATCH', '/me/profile', {
			cookie: u.cookie,
			body: { avatar: wide.body.key }
		});
		expect(bad.status).toBe(400);
		const someoneElse = await upload(await createUser(env), png(80, 80));
		expect(
			(
				await call('PATCH', '/me/profile', {
					cookie: u.cookie,
					body: { avatar: someoneElse.body.key }
				})
			).status
		).toBe(400);
		const first = await upload(u, png(80, 80));
		expect(
			(await call('PATCH', '/me/profile', { cookie: u.cookie, body: { avatar: first.body.key } }))
				.status
		).toBe(200);
		const row = await env.DB.prepare('SELECT avatar_key FROM users WHERE id = ?')
			.bind(u.id)
			.first<string>('avatar_key');
		expect(row).toBe(`${first.body.key}.png`);
		const second = await upload(u, png(80, 80));
		await call('PATCH', '/me/profile', { cookie: u.cookie, body: { avatar: second.body.key } });
		expect(await count(env, 'media_trash', 'sha256 = ?', first.body.key)).toBe(1);
		await call('PATCH', '/me/profile', { cookie: u.cookie, body: { avatar: null } });
		expect(await count(env, 'media_trash', 'sha256 = ?', second.body.key)).toBe(1);
	});
});

describe('health', () => {
	it('reports which storage is configured, never its settings', async () => {
		const res = await call('GET', '/health');
		const body = await res.data();
		expect(body).toEqual({ ok: true, media: 'b2', uploads: true });
		expect(JSON.stringify(body)).not.toContain('test-app-key');
	});
});
