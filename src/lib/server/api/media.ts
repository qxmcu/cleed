// POST /api/upload (CLAUDE.md › Security: auth, ≤ 200 KB, magic bytes, WebP/PNG/JPEG only;
// ?kind=gif also takes a GIF, for GIFs in comments and chat).
// Behind UPLOADS_ENABLED: while it is not "true" (or R2 is not bound) the endpoint answers
// 503 uploads_disabled and the UI hides every upload control.
import { Hono } from 'hono';
import type { ApiEnv } from './app.ts';
import { ApiError } from '../errors.ts';
import { enforceRateLimit } from '../ratelimit.ts';
import { requireWriter } from '../permissions.ts';
import { sha256Hex } from '../keys.ts';
import { MAX_UPLOAD_BYTES, sniffImage } from '../content/image.ts';
import { addGif, listGifs, removeGif } from '../content/gifs.ts';
import { searchGiphy } from '../content/giphy.ts';
import { jsonBody } from './app.ts';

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
		const gif = c.req.query('kind') === 'gif';
		const info = sniffImage(bytes, { gif });
		if (!info)
			throw new ApiError(
				415,
				'unsupported_type',
				gif ? 'Use a GIF, WebP, PNG or JPEG image.' : 'Use a WebP, PNG or JPEG image.'
			);
		const thumbhash = c.req.header('x-thumbhash') ?? null;
		if (thumbhash !== null && !/^[A-Za-z0-9+/=_-]{8,64}$/.test(thumbhash))
			throw new ApiError(400, 'bad_request', 'That request was not valid.');
		const sha = await sha256Hex(bytes);
		const key = `${sha}.${info.ext}`;
		// Chat uploads are scoped 'dm' (deleted after 30 days, never shown on public pages).
		const scope = c.req.query('purpose') === 'dm' ? 'dm' : 'public';
		const existing = await c
			.get('db')
			.first<{ scope: string }>('SELECT scope FROM media WHERE sha256 = ?', sha);
		if (existing && existing.scope === 'dm' && scope === 'public')
			await c.get('db').run("UPDATE media SET scope = 'public' WHERE sha256 = ?", sha);
		if (!existing) {
			await c.env.MEDIA!.put(key, bytes, {
				httpMetadata: {
					contentType: info.mime,
					// Chat photos are deleted after 30 days or when the sender deletes them, so edge
					// caches keep them for an hour, not a year (7·M5).
					cacheControl:
						scope === 'dm' ? 'public, max-age=3600' : 'public, max-age=31536000, immutable'
				}
			});
			await c
				.get('db')
				.run(
					'INSERT OR IGNORE INTO media (sha256, r2_key, uploader_id, mime, bytes, width, height, thumbhash, scope) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
					sha,
					key,
					me.id,
					info.mime,
					bytes.byteLength,
					info.width,
					info.height,
					thumbhash,
					scope
				);
		}
		// Every uploader gets a link to the stored image, so a second member uploading the same
		// bytes can use it too (the first uploader stays on the media row for audits).
		await c
			.get('db')
			.run('INSERT OR IGNORE INTO media_uploads (sha256, user_id) VALUES (?, ?)', sha, me.id);
		return c.json({ key: sha, width: info.width, height: info.height, thumbhash }, 201);
	});
	// GIPHY search (server-side, so the browser never calls GIPHY's API). G only for under-18s.
	r.get('/gifs/giphy', async (c) => {
		const me = c.get('me');
		if (!me) throw new ApiError(401, 'unauthorized', 'Sign in first.');
		await enforceRateLimit(c.env.RL_UPLOAD, `giphy:${me.id}`);
		c.header('cache-control', 'private, max-age=300');
		const teenChat = c.req.query('teen') === '1';
		return c.json(
			await searchGiphy(c.env, {
				q: c.req.query('q') ?? '',
				offset: Number(c.req.query('cursor') ?? 0),
				rating: me.ageBand === '18+' && !teenChat ? 'pg-13' : 'g'
			})
		);
	});
	// The Cleed-hosted GIF set: anyone signed in browses it; admins curate it.
	r.get('/gifs', async (c) => {
		if (!c.get('me')) throw new ApiError(401, 'unauthorized', 'Sign in first.');
		return c.json(
			await listGifs(c.env, c.get('db'), {
				q: c.req.query('q') ?? '',
				cursor: c.req.query('cursor') ?? null
			})
		);
	});
	r.post('/admin/gifs', async (c) =>
		c.json(await addGif(c.env, c.get('db'), c.get('me'), await jsonBody(c.req.raw)), 201)
	);
	r.delete('/admin/gifs/:key', async (c) =>
		c.json(await removeGif(c.env, c.get('me'), c.req.param('key')))
	);
	return r;
}
