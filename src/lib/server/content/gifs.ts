// The Cleed-hosted GIF set (docs/last-minute-add-ons.md, items 8–9). Admins add GIFs that were
// uploaded through /api/upload; members pick them in comments and chats. In chats with
// under-18s only these GIFs are allowed (no uploads), so nothing unvetted reaches teens.
import { ApiError, errors } from '../errors.ts';
import type { Db } from '../db.ts';
import type { SessionUser } from '../auth/session.ts';
import { isAdmin } from '../permissions.ts';

export const GIF_PAGE = 25;

export type GifItem = {
	key: string;
	title: string;
	url: string | null;
	width: number;
	height: number;
};

const urlFor = (env: Env, key: string) =>
	env.MEDIA_ORIGIN ? `${env.MEDIA_ORIGIN.replace(/\/$/, '')}/${key}` : null;

export async function listGifs(
	env: Env,
	db: Db,
	opts: { q: string; cursor: string | null }
): Promise<{ items: GifItem[]; nextCursor: string | null }> {
	const q = opts.q.trim().toLowerCase().slice(0, 40);
	const cursor = opts.cursor && /^\d+$/.test(opts.cursor) ? Number(opts.cursor) : null;
	const like = `%${q.replace(/[\\%_]/g, (m) => '\\' + m)}%`;
	const rows = await db.all<{
		seq: number;
		sha256: string;
		title: string;
		r2_key: string;
		width: number;
		height: number;
	}>(
		`SELECT g.seq, g.sha256, g.title, m.r2_key, m.width, m.height
		   FROM gif_library g INDEXED BY gif_library_live JOIN media m ON m.sha256 = g.sha256
		  WHERE g.removed = 0 ${cursor ? 'AND g.seq < ?' : ''}
		    ${q ? "AND (lower(g.title) LIKE ? ESCAPE '\\' OR lower(g.tags) LIKE ? ESCAPE '\\')" : ''}
		  ORDER BY g.seq DESC LIMIT ?`,
		...(cursor ? [cursor] : []),
		...(q ? [like, like] : []),
		GIF_PAGE + 1
	);
	const page = rows.slice(0, GIF_PAGE);
	return {
		items: page.map((r) => ({
			key: r.sha256,
			title: r.title,
			url: urlFor(env, r.r2_key),
			width: r.width,
			height: r.height
		})),
		nextCursor: rows.length > GIF_PAGE ? String(page.at(-1)!.seq) : null
	};
}

/** The library entry for a media key, or null when it isn't a live library GIF. */
export async function libraryGif(db: Db, key: string) {
	if (!/^[a-f0-9]{64}$/.test(key)) return null;
	return db.first<{ title: string }>(
		'SELECT title FROM gif_library WHERE sha256 = ? AND removed = 0',
		key
	);
}

export async function addGif(
	env: Env,
	db: Db,
	me: SessionUser | null,
	raw: { key?: unknown; title?: unknown; tags?: unknown },
	now = Date.now()
) {
	if (!me) throw errors.unauthorized();
	if (!isAdmin(me)) throw errors.forbidden();
	const key = typeof raw.key === 'string' ? raw.key : '';
	const title = typeof raw.title === 'string' ? raw.title.trim().slice(0, 80) : '';
	const tags = typeof raw.tags === 'string' ? raw.tags.trim().toLowerCase().slice(0, 200) : '';
	if (!title) throw new ApiError(400, 'title_required', 'Give the GIF a short title.');
	const media = /^[a-f0-9]{64}$/.test(key)
		? await db.first<{ mime: string }>(
				"SELECT mime FROM media WHERE sha256 = ? AND scope = 'public'",
				key
			)
		: null;
	if (!media) throw new ApiError(400, 'gif_media', 'Upload the GIF first.');
	if (media.mime !== 'image/gif' && media.mime !== 'image/webp')
		throw new ApiError(400, 'gif_type', 'Only GIF or animated WebP files can go in the GIF set.');
	await env.DB.prepare(
		`INSERT INTO gif_library (sha256, title, tags, added_by, created_at) VALUES (?, ?, ?, ?, ?)
		 ON CONFLICT (sha256) DO UPDATE SET title = excluded.title, tags = excluded.tags, removed = 0`
	)
		.bind(key, title, tags, me.id, now)
		.run();
	return { key, title };
}

export async function removeGif(env: Env, me: SessionUser | null, key: string) {
	if (!me) throw errors.unauthorized();
	if (!isAdmin(me)) throw errors.forbidden();
	await env.DB.prepare('UPDATE gif_library SET removed = 1 WHERE sha256 = ?').bind(key).run();
	return { ok: true };
}
