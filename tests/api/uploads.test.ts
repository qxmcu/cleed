// /api/upload (CLAUDE.md › Security: auth, ≤ 200 KB, magic bytes, WebP/PNG/JPEG only; behind UPLOADS_ENABLED).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sniffImage } from '#lib/server/content/image.ts';
import { createTestEnv, settle, type TestEnv } from '../helpers/env.ts';
import { count, createUser } from '../helpers/fixtures.ts';
import { apiClient } from '../helpers/api.ts';

function png(w: number, h: number, extra = 0) {
	const b = new Uint8Array(33 + extra);
	b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
	new DataView(b.buffer).setUint32(16, w);
	new DataView(b.buffer).setUint32(20, h);
	return b;
}
function jpeg(w: number, h: number) {
	return new Uint8Array([
		0xff,
		0xd8,
		0xff,
		0xe0,
		0,
		16,
		...new Array(14).fill(0),
		0xff,
		0xc0,
		0,
		17,
		8,
		h >> 8,
		h & 255,
		w >> 8,
		w & 255,
		3,
		0,
		0,
		0,
		0,
		0,
		0
	]);
}
function webpX(w: number, h: number) {
	const b = new Uint8Array(30);
	b.set(
		[...'RIFF'].map((c) => c.charCodeAt(0)),
		0
	);
	b.set(
		[...'WEBPVP8X'].map((c) => c.charCodeAt(0)),
		8
	);
	const W = w - 1;
	const H = h - 1;
	b.set([W & 255, (W >> 8) & 255, W >> 16, H & 255, (H >> 8) & 255, H >> 16], 24);
	return b;
}

describe('sniffImage', () => {
	it('reads type and size from the header only', () => {
		expect(sniffImage(png(640, 480))).toMatchObject({ mime: 'image/png', width: 640, height: 480 });
		expect(sniffImage(jpeg(800, 600))).toMatchObject({
			mime: 'image/jpeg',
			width: 800,
			height: 600
		});
		expect(sniffImage(webpX(1200, 630))).toMatchObject({
			mime: 'image/webp',
			width: 1200,
			height: 630
		});
	});
	it('refuses everything else', () => {
		expect(sniffImage(new TextEncoder().encode('GIF89a......................'))).toBeNull();
		expect(
			sniffImage(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))
		).toBeNull();
		expect(sniffImage(png(0, 10))).toBeNull();
		expect(sniffImage(png(9000, 10))).toBeNull();
	});
});

describe('/api/upload', () => {
	let env: TestEnv;
	let dispose: () => Promise<void>;
	const stored = new Map<string, Uint8Array>();
	const r2 = {
		put: async (k: string, v: Uint8Array) => void stored.set(k, v)
	} as unknown as R2Bucket;
	beforeAll(async () => ({ env, dispose } = await createTestEnv()));
	afterAll(() => dispose());

	it('answers 503 uploads_disabled while the flag is off', async () => {
		const api = apiClient(env);
		const u = await createUser(env);
		const res = await api('POST', '/upload', {
			cookie: u.cookie,
			raw: png(10, 10) as BodyInit,
			headers: { 'content-length': '33' }
		});
		expect(res.status).toBe(503);
		expect((await res.data()).error.code).toBe('uploads_disabled');
	});

	it('when on: needs a writer, caps size, checks magic bytes and stores by hash', async () => {
		const on = { ...env, UPLOADS_ENABLED: 'true', MEDIA: r2 } as TestEnv;
		const api = apiClient(on);
		const u = await createUser(env);
		const send = (bytes: Uint8Array, cookie = u.cookie) =>
			api('POST', '/upload', {
				cookie,
				raw: bytes as BodyInit,
				headers: { 'content-length': String(bytes.length) }
			});
		expect((await send(png(10, 10), '')).status).toBe(401);
		const big = await send(png(10, 10, 205_000));
		expect(big.status).toBe(413);
		const svg = await send(new TextEncoder().encode('<svg></svg>'.padEnd(40)));
		expect((await svg.data()).error.code).toBe('unsupported_type');
		const ok = await send(png(64, 32));
		expect(ok.status).toBe(201);
		const out = await ok.data();
		expect(out).toMatchObject({ width: 64, height: 32 });
		expect(out.key).toMatch(/^[a-f0-9]{64}$/);
		expect(stored.has(`${out.key}.png`)).toBe(true);
		expect(await count(env, 'media', 'sha256 = ? AND uploader_id = ?', out.key, u.id)).toBe(1);
	});

	it('a second member who uploads the same image can use it (7·H2, 5·M11)', async () => {
		const on = { ...env, UPLOADS_ENABLED: 'true', MEDIA: r2 } as TestEnv;
		const api = apiClient(on);
		const first = await createUser(env);
		const second = await createUser(env);
		const bytes = png(48, 48);
		const send = (cookie: string) =>
			api('POST', '/upload', {
				cookie,
				raw: bytes as BodyInit,
				headers: { 'content-length': String(bytes.length) }
			});
		expect((await send(first.cookie)).status).toBe(201);
		const { key } = await (await send(second.cookie)).data();
		const res = await api('POST', '/posts', {
			cookie: second.cookie,
			body: {
				type: 'post',
				title: 'Same picture',
				body: 'A picture someone else also uploaded.',
				flair: 'ask',
				contentAck: true,
				images: [{ key, alt: 'A small square', ai: false }]
			}
		});
		expect(res.status).toBe(201);
		await settle(env);
	});
});
