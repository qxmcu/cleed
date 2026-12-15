// Uploaded images, served by the main Worker under MEDIA_ORIGIN (https://cleed.fyi/media). The
// bucket stays private: this Worker answers <origin>/<key> by looking in the Cache API first, and
// only on a miss reads the object from storage with a signed request and caches it. The hook calls
// serveMedia before anything that could set a cookie, so media responses never carry Set-Cookie,
// and the cache key is a synthetic URL, so the cookies a browser sends never split or leak it.
// MEDIA_ORIGIN may also be a bare host (a separate media domain); then every path on it is media.
//
// - Public images: /<sha256>[.<ext>]. Immutable keys (the name is the content hash), so browsers
//   keep them for a year. The edge copy lives 7 days, so a deleted image leaves every data
//   centre within a week even though a purge only reaches the local one.
// - Chat images: /dm/<sha256>[.<ext>]?e=<expiry>&s=<signature>. The main site signs the URL only
//   after checking the viewer is in the conversation; the link works for 1–2 hours and the
//   response is cached privately for an hour.
// Responses never set cookies, always carry nosniff and the stored type, and on a storage
// failure an "image unavailable" placeholder is served (not cached) instead of an error page.
import { b64url, keyedHash, timingSafeEqual } from '../keys.ts';
import { mediaStore, StorageError } from './store.ts';
import { recordStorageFailure, UsageMeter } from './usage.ts';

const PUBLIC_CACHE = 'public, max-age=31536000, immutable';
const PUBLIC_EDGE_TTL = 7 * 86_400;
const DM_CACHE = 'private, max-age=3600';
const DM_LINK_MS = 3_600_000;
const IMAGE_TYPES = new Set(['image/webp', 'image/png', 'image/jpeg', 'image/gif']);
const PATH = /^\/(dm\/)?([a-f0-9]{64})(?:\.(webp|png|jpg|gif))?$/;

type Waiter = (p: Promise<unknown>) => void;

function parseOrigin(env: Pick<Env, 'MEDIA_ORIGIN'>): { host: string; base: string } | null {
	if (!env.MEDIA_ORIGIN) return null;
	try {
		const u = new URL(env.MEDIA_ORIGIN);
		return { host: u.host, base: u.pathname.replace(/\/+$/, '') };
	} catch {
		return null;
	}
}

/** The media host name (from MEDIA_ORIGIN), or null when none is set. */
export function mediaHost(env: Pick<Env, 'MEDIA_ORIGIN'>): string | null {
	return parseOrigin(env)?.host ?? null;
}

/**
 * The image path inside MEDIA_ORIGIN for a request URL (for example "/<sha>.webp" or
 * "/dm/<sha>"), or null when the URL is not a media URL. With a path origin
 * (https://cleed.fyi/media) only /media/... matches; with a bare host every path on it does.
 */
export function mediaPath(env: Pick<Env, 'MEDIA_ORIGIN'>, url: URL): string | null {
	const o = parseOrigin(env);
	if (!o || url.host !== o.host) return null;
	if (!o.base) return url.pathname;
	return url.pathname.startsWith(`${o.base}/`) ? url.pathname.slice(o.base.length) : null;
}

export const mediaOrigin = (env: Pick<Env, 'MEDIA_ORIGIN'>) =>
	env.MEDIA_ORIGIN ? env.MEDIA_ORIGIN.replace(/\/+$/, '') : null;

/** Public URL for a stored image key (sha256, with or without the extension). */
export function publicMediaUrl(env: Pick<Env, 'MEDIA_ORIGIN'>, key: string | null | undefined) {
	const origin = mediaOrigin(env);
	return key && origin ? `${origin}/${key}` : null;
}

/** A member's avatar picture, or null (initials show instead). */
export function avatarUrl(env: Env, key: string | null | undefined): string | null {
	if (!key || env.UPLOADS_ENABLED !== 'true') return null;
	return publicMediaUrl(env, key);
}

const linkExpiry = (now: number) =>
	Math.ceil((now + DM_LINK_MS) / DM_LINK_MS) * (DM_LINK_MS / 1000);

async function dmSignature(env: Env, sha: string, exp: number) {
	const hex = await keyedHash(env.DATA_KEY, 'media', `dm:${sha}:${exp}`);
	return b64url.encode(
		Uint8Array.from(
			hex
				.slice(0, 32)
				.match(/../g)!
				.map((h) => parseInt(h, 16))
		)
	);
}

/**
 * A short-lived link to a chat image. Call it only after checking that the viewer is in the
 * conversation. The expiry is rounded to the hour, so the URL (and the browser's cached copy)
 * stays the same for a while.
 */
export async function signedDmMediaUrl(env: Env, key: string, now = Date.now()) {
	const origin = mediaOrigin(env);
	const sha = key.slice(0, 64);
	if (!origin || !/^[a-f0-9]{64}$/.test(sha)) return null;
	const exp = linkExpiry(now);
	return `${origin}/dm/${key}?e=${exp}&s=${await dmSignature(env, sha, exp)}`;
}

/** Cache API keys (one per kind, so a chat image is never served on the public path). */
const cacheKey = (env: Env, kind: 'pub' | 'dm', sha: string) =>
	new Request(`https://${mediaHost(env) ?? 'media.invalid'}/__cache/${kind}/${sha}`);

function edgeCache(): Cache | null {
	const c = (globalThis as { caches?: CacheStorage & { default?: Cache } }).caches;
	return c?.default ?? null;
}

/** Drops both cached copies of an image in this data centre (after a delete). */
export async function purgeMediaCache(env: Env, sha: string, cache = edgeCache()) {
	if (!cache) return;
	await Promise.all([
		cache.delete(cacheKey(env, 'pub', sha)),
		cache.delete(cacheKey(env, 'dm', sha))
	]).catch(() => undefined);
}

const BASE_HEADERS: Record<string, string> = {
	'X-Content-Type-Options': 'nosniff',
	'Cross-Origin-Resource-Policy': 'same-site',
	'Content-Security-Policy': "default-src 'none'; sandbox",
	'Content-Disposition': 'inline',
	'Referrer-Policy': 'no-referrer',
	'Strict-Transport-Security': 'max-age=31536000; includeSubDomains'
};

// A calm "image unavailable" picture: a soft frame with a small mountain-and-sun glyph. It is an
// image, not a page, so it can't read the site's CSS tokens; a translucent neutral works on both
// themes.
const PLACEHOLDER = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 90" width="120" height="90" role="img" aria-label="Image unavailable"><rect width="120" height="90" fill="rgb(128 128 128 / 0.14)"/><g fill="none" stroke="rgb(128 128 128 / 0.55)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M44 58l10-12 8 9 6-6 10 9"/><circle cx="70" cy="38" r="4"/></g></svg>`;

function placeholder(status: number): Response {
	return new Response(PLACEHOLDER, {
		status,
		headers: { ...BASE_HEADERS, 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-store' }
	});
}

function withHeaders(body: BodyInit | null, mime: string, cacheControl: string, head: boolean) {
	return new Response(head ? null : body, {
		status: 200,
		headers: { ...BASE_HEADERS, 'Content-Type': mime, 'Cache-Control': cacheControl }
	});
}

export async function serveMedia(
	env: Env,
	request: Request,
	waitUntil: Waiter,
	opts: { cache?: Cache | null; now?: number } = {}
): Promise<Response> {
	const cache = opts.cache === undefined ? edgeCache() : opts.cache;
	const now = opts.now ?? Date.now();
	if (request.method !== 'GET' && request.method !== 'HEAD')
		return new Response(null, { status: 405, headers: { ...BASE_HEADERS, Allow: 'GET, HEAD' } });
	const head = request.method === 'HEAD';
	const url = new URL(request.url);
	const path = mediaPath(env, url) ?? url.pathname;
	if (path === '/robots.txt' && !parseOrigin(env)?.base)
		return new Response('User-agent: *\nDisallow: /dm/\n', {
			headers: { ...BASE_HEADERS, 'Content-Type': 'text/plain', 'Cache-Control': 'max-age=86400' }
		});
	const m = PATH.exec(path);
	if (!m) return placeholder(404);
	const dm = !!m[1];
	const sha = m[2]!;
	if (dm) {
		const exp = Number(url.searchParams.get('e'));
		const sig = url.searchParams.get('s') ?? '';
		if (!Number.isInteger(exp) || exp * 1000 < now || exp * 1000 > now + 3 * DM_LINK_MS)
			return placeholder(403);
		if (!timingSafeEqual(sig, await dmSignature(env, sha, exp))) return placeholder(403);
	}
	const kind = dm ? 'dm' : 'pub';
	const cacheControl = dm ? DM_CACHE : PUBLIC_CACHE;
	const key = cacheKey(env, kind, sha);
	const hit = await cache?.match(key).catch(() => undefined);
	if (hit) {
		const mime = hit.headers.get('Content-Type') ?? 'application/octet-stream';
		return withHeaders(hit.body, mime, cacheControl, head);
	}
	const row = await env.DB.prepare('SELECT r2_key, mime, scope FROM media WHERE sha256 = ?')
		.bind(sha)
		.first<{ r2_key: string; mime: string; scope: 'public' | 'dm' }>();
	// Chat-only images are never served on the public path, and only image types are served.
	if (!row || (!dm && row.scope !== 'public')) return placeholder(404);
	if (!IMAGE_TYPES.has(row.mime)) return placeholder(404);
	const meter = new UsageMeter();
	const store = mediaStore(env, meter.count);
	if (!store) return placeholder(503);
	let bytes: ArrayBuffer;
	try {
		const obj = await store.get(row.r2_key);
		if (!obj) return placeholder(404);
		bytes = await new Response(obj.body).arrayBuffer();
	} catch (err) {
		const capped = err instanceof StorageError && err.capped;
		waitUntil(recordStorageFailure(env, capped, now).catch(() => undefined));
		console.error(JSON.stringify({ level: 'error', where: 'media', message: String(err) }));
		return placeholder(503);
	} finally {
		waitUntil(meter.flush(env, now).catch(() => undefined));
	}
	if (cache) {
		const ttl = dm ? 3600 : PUBLIC_EDGE_TTL;
		waitUntil(
			cache
				.put(
					key,
					new Response(bytes, {
						headers: { 'Content-Type': row.mime, 'Cache-Control': `public, max-age=${ttl}` }
					})
				)
				.catch(() => undefined)
		);
	}
	return withHeaders(bytes, row.mime, cacheControl, head);
}
