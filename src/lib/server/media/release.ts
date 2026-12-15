// Deleting stored images. Images are stored once per content hash and can be shared, so a file
// is only deleted when nothing uses it any more:
// - no other member uploaded the same bytes (media_uploads),
// - nothing of the member's that is still live shows it (posts, comments, a build cover, a
//   Discover logo, an avatar), and it isn't in the Cleed GIF set or in a chat message.
// Releasing moves the file's key to media_trash and removes the media row in one batch; the
// storage delete (and the cache purge) happens in drainMediaTrash, a few at a time, so a big
// account deletion never exceeds a request's subrequest limit.
import { mediaStore, StorageError } from './store.ts';
import { purgeMediaCache } from './serve.ts';
import { recordStorageFailure, UsageMeter } from './usage.ts';

export const TRASH_BATCH = 20;

const SHA = /^[a-f0-9]{64}$/;

/** Moves the queued rows' bytes off the stored total, then removes the media rows (and links). */
function finishQueue(env: Env, shas: string[] | null): D1PreparedStatement[] {
	const inTrash = shas
		? `sha256 IN (SELECT sha256 FROM media_trash WHERE sha256 IN (${shas.map(() => '?').join(',')}))`
		: 'sha256 IN (SELECT sha256 FROM media_trash)';
	const args = shas ?? [];
	return [
		env.DB.prepare(
			`UPDATE counters SET value = max(0, value - (SELECT coalesce(sum(bytes), 0) FROM media WHERE ${inTrash}))
			  WHERE key = 'media_bytes'`
		).bind(...args),
		env.DB.prepare(
			`UPDATE counters SET value = max(0, value - (SELECT count(*) FROM media WHERE ${inTrash}))
			  WHERE key = 'media_objects'`
		).bind(...args),
		env.DB.prepare(`DELETE FROM media_uploads WHERE ${inTrash}`).bind(...args),
		env.DB.prepare(`DELETE FROM media WHERE ${inTrash}`).bind(...args)
	];
}

// Shared conditions: nobody else uploaded it, and it isn't in the GIF set, a chat message, any
// live build cover, any Discover logo or anyone's avatar.
const NOT_SHARED = `
	NOT EXISTS (SELECT 1 FROM media_uploads o WHERE o.sha256 = m.sha256 AND o.user_id != ?1)
	AND NOT EXISTS (SELECT 1 FROM gif_library g WHERE g.sha256 = m.sha256)
	AND NOT EXISTS (SELECT 1 FROM dm_messages d INDEXED BY dm_messages_media_sha WHERE d.media_sha = m.sha256)
	AND NOT EXISTS (SELECT 1 FROM discover_listings l INDEXED BY discover_logo WHERE l.logo_key = m.sha256)`;

/**
 * After a member deletes their own post or comment (or replaces their avatar): queue the images
 * it used that nothing else uses. `shas` are the media keys that content held.
 */
export async function releaseMedia(env: Env, userId: string, shas: string[]): Promise<number> {
	const keys = [...new Set(shas.filter((s) => SHA.test(s)))].slice(0, 20);
	if (!keys.length) return 0;
	const like = (k: string) => `%${k}%`;
	const queued = await env.DB.batch(
		keys.map((sha) =>
			env.DB.prepare(
				`INSERT OR IGNORE INTO media_trash (r2_key, sha256)
				 SELECT m.r2_key, m.sha256 FROM media m
				  WHERE m.sha256 = ?2 AND m.scope = 'public'
				    AND EXISTS (SELECT 1 FROM media_uploads u WHERE u.sha256 = m.sha256 AND u.user_id = ?1)
				    AND ${NOT_SHARED}
				    AND NOT EXISTS (SELECT 1 FROM builds b INDEXED BY builds_cover_key JOIN posts p ON p.id = b.post_id
				                     WHERE b.cover_key = m.sha256 AND p.status != 'deleted')
				    AND NOT EXISTS (SELECT 1 FROM users a INDEXED BY users_avatar_key WHERE a.avatar_key = m.r2_key)
				    AND NOT EXISTS (SELECT 1 FROM posts p INDEXED BY posts_author_created
				                     WHERE p.author_id = ?1 AND p.status != 'deleted' AND p.images LIKE ?3)
				    AND NOT EXISTS (SELECT 1 FROM comments c INDEXED BY comments_author_created
				                     WHERE c.author_id = ?1 AND c.media LIKE ?3)`
			).bind(userId, sha, like(sha))
		)
	);
	const count = queued.reduce((n, r) => n + (r.meta.changes ?? 0), 0);
	if (count) await env.DB.batch(finishQueue(env, keys));
	return count;
}

/**
 * Account deletion: queue every public image only this member uploaded. Runs inside the wipe
 * batch, after their posts are deleted and their comments emptied, before media_uploads goes.
 */
export function releaseAccountMediaStatements(env: Env, userId: string): D1PreparedStatement[] {
	return [
		env.DB.prepare(
			`INSERT OR IGNORE INTO media_trash (r2_key, sha256)
			 SELECT m.r2_key, m.sha256 FROM media_uploads u JOIN media m ON m.sha256 = u.sha256
			  WHERE u.user_id = ?1 AND ${NOT_SHARED}
			    AND NOT EXISTS (SELECT 1 FROM users a INDEXED BY users_avatar_key
			                     WHERE a.avatar_key = m.r2_key AND a.id != ?1)`
		).bind(userId),
		...finishQueue(env, null)
	];
}

/** Chat images: queue those (scope 'dm') that no chat message uses any more. */
export async function releaseDmMedia(env: Env, shas: string[]): Promise<number> {
	const keys = [...new Set(shas.filter((s) => SHA.test(s)))];
	if (!keys.length) return 0;
	const res = await env.DB.prepare(
		`INSERT OR IGNORE INTO media_trash (r2_key, sha256)
		 SELECT m.r2_key, m.sha256 FROM media m
		  WHERE m.sha256 IN (${keys.map(() => '?').join(',')}) AND m.scope = 'dm'
		    AND NOT EXISTS (SELECT 1 FROM dm_messages d INDEXED BY dm_messages_media_sha WHERE d.media_sha = m.sha256)`
	)
		.bind(...keys)
		.run();
	const count = res.meta.changes ?? 0;
	if (count) await env.DB.batch(finishQueue(env, keys));
	return count;
}

/** Deletes up to `limit` queued files from storage and purges their cached copies. */
export async function drainMediaTrash(
	env: Env,
	limit = TRASH_BATCH,
	now = Date.now()
): Promise<{ mediaDeleted: number; mediaTrashLeft: boolean }> {
	const meter = new UsageMeter();
	const store = mediaStore(env, meter.count);
	if (!store) return { mediaDeleted: 0, mediaTrashLeft: false };
	const rows = (
		await env.DB.prepare('SELECT r2_key, sha256 FROM media_trash ORDER BY queued_at LIMIT ?')
			.bind(limit + 1)
			.all<{ r2_key: string; sha256: string }>()
	).results;
	let deleted = 0;
	try {
		for (const row of rows.slice(0, limit)) {
			// Uploaded again since it was queued: the file is in use, keep it.
			const live = await env.DB.prepare('SELECT 1 FROM media WHERE sha256 = ?')
				.bind(row.sha256)
				.first();
			if (!live) {
				await store.delete(row.r2_key);
				await purgeMediaCache(env, row.sha256);
				deleted += 1;
			}
			await env.DB.prepare('DELETE FROM media_trash WHERE r2_key = ?').bind(row.r2_key).run();
		}
	} catch (err) {
		// Leave the rest queued for the next run.
		const capped = err instanceof StorageError && err.capped;
		await recordStorageFailure(env, capped, now).catch(() => undefined);
		console.error(JSON.stringify({ level: 'error', where: 'media-trash', message: String(err) }));
	} finally {
		await meter.flush(env, now).catch(() => undefined);
	}
	return { mediaDeleted: deleted, mediaTrashLeft: rows.length > limit };
}
