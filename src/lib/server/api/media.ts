// POST /api/upload (CLAUDE.md › Security: auth, ≤ 200 KB, magic bytes, WebP/PNG/JPEG only).
// Behind UPLOADS_ENABLED: while it is not "true" (or R2 is not bound) the endpoint answers
// 503 uploads_disabled and the UI hides every upload control.
import { Hono } from 'hono';
import type { ApiEnv } from './app.ts';
import { ApiError } from '../errors.ts';
import { enforceRateLimit } from '../ratelimit.ts';
import { requireWriter } from '../permissions.ts';
import { sha256Hex } from '../keys.ts';
import { MAX_UPLOAD_BYTES, sniffImage } from '../content/image.ts';

export function uploadsEnabled(env: Env): boolean {
	return env.UPLOADS_ENABLED === 'true' && !!env.MEDIA;
}

export function mediaRoutes() {
	const r = new Hono<ApiEnv>();
	r.post('/upload', async (c) => {
		if (!uploadsEnabled(c.env))
			throw new ApiError(503, 'uploads_disabled', 'Image uploads are not available yet.');
		const me = requireWriter(c.get('me'));
		await enforceRateLimit(c.env.RL_UPLOAD, `user:${me.id}`);
		const declared = Number(c.req.header('content-length') ?? NaN);
		if (!Number.isFinite(declared) || declared > MAX_UPLOAD_BYTES) {
			throw new ApiError(413, 'too_large', 'Images must be 200 KB or smaller.');
		}
		const bytes = new Uint8Array(await c.req.arrayBuffer());
		if (bytes.byteLength === 0) throw new ApiError(400, 'empty', 'That file is empty.');
		if (bytes.byteLength > MAX_UPLOAD_BYTES)
			throw new ApiError(413, 'too_large', 'Images must be 200 KB or smaller.');
		const info = sniffImage(bytes);
		if (!info) throw new ApiError(415, 'unsupported_type', 'Use a WebP, PNG or JPEG image.');
		const thumbhash = c.req.header('x-thumbhash') ?? null;
		if (thumbhash !== null && !/^[A-Za-z0-9+/=_-]{8,64}$/.test(thumbhash))
			throw new ApiError(400, 'bad_request', 'That request was not valid.');
		const sha = await sha256Hex(bytes);
		const key = `${sha}.${info.ext}`;
		const existing = await c.get('db').first('SELECT 1 FROM media WHERE sha256 = ?', sha);
		if (!existing) {
			await c.env.MEDIA!.put(key, bytes, {
				httpMetadata: {
					contentType: info.mime,
					cacheControl: 'public, max-age=31536000, immutable'
				}
			});
			await c
				.get('db')
				.run(
					'INSERT OR IGNORE INTO media (sha256, r2_key, uploader_id, mime, bytes, width, height, thumbhash) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
					sha,
					key,
					me.id,
					info.mime,
					bytes.byteLength,
					info.width,
					info.height,
					thumbhash
				);
		}
		return c.json({ key: sha, width: info.width, height: info.height, thumbhash }, 201);
	});
	return r;
}
