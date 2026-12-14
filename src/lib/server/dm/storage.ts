// Chat storage limits (docs/last-minute-add-ons.md, item 7), run by the daily and hourly jobs.
// - Chat photos and uploaded GIFs: 30 days after sending, the message keeps its alt text and
//   shows "Photo expired"; the file is deleted from R2 once no newer message uses it. GIFs
//   from the Cleed GIF set stay (they are shared and stored once).
// - Messages older than 90 days are packed into compressed, encrypted blocks of up to 100
//   messages (one row each, no per-message indexes). Archived messages stay readable, in order,
//   but can't be edited, reacted to or replied to. Deleted messages aren't archived: the
//   retention job removes them.
import type { Db } from '../db.ts';
import { decrypt, decryptBytes, encryptBytes } from '../crypto.ts';

export const DM_MEDIA_TTL_MS = 30 * 86_400_000;
export const DM_ARCHIVE_AFTER_MS = 90 * 86_400_000;
export const DM_ARCHIVE_BLOCK = 100;
const MEDIA_BATCH = 200;

export async function pruneDmMedia(env: Env, now = Date.now()) {
	const cutoff = now - DM_MEDIA_TTL_MS;
	const rows = await env.DB.prepare(
		`SELECT id, media_sha FROM dm_messages INDEXED BY dm_messages_media_age
		  WHERE media_sha IS NOT NULL AND created_at < ? AND media_sha NOT LIKE 'giphy:%'
		    AND media_sha NOT IN (SELECT sha256 FROM gif_library WHERE removed = 0)
		  LIMIT ${MEDIA_BATCH}`
	)
		.bind(cutoff)
		.all<{ id: string; media_sha: string }>();
	const items = rows.results;
	if (!items.length) return { dmMediaExpired: 0, dmMediaDeleted: 0 };
	await env.DB.prepare(
		`UPDATE dm_messages SET media_sha = NULL, media_expired = 1
		  WHERE id IN (${items.map(() => '?').join(',')})`
	)
		.bind(...items.map((r) => r.id))
		.run();
	const deleted = await deleteOrphanDmMedia(env, [...new Set(items.map((r) => r.media_sha))]);
	return { dmMediaExpired: items.length, dmMediaDeleted: deleted };
}

/**
 * Deletes chat-only images (scope 'dm') that no chat message uses any more, from R2 and the
 * media table. Used when photos expire and when a sender deletes a photo for everyone (7·M5).
 */
export async function deleteOrphanDmMedia(env: Env, shas: string[]): Promise<number> {
	if (!shas.length) return 0;
	const orphans = await env.DB.prepare(
		`SELECT m.sha256, m.r2_key FROM media m
		  WHERE m.sha256 IN (${shas.map(() => '?').join(',')}) AND m.scope = 'dm'
		    AND NOT EXISTS (SELECT 1 FROM dm_messages d INDEXED BY dm_messages_media_sha WHERE d.media_sha = m.sha256)`
	)
		.bind(...shas)
		.all<{ sha256: string; r2_key: string }>();
	if (!orphans.results.length) return 0;
	await env.MEDIA?.delete(orphans.results.map((o) => o.r2_key));
	await env.DB.prepare(
		`DELETE FROM media WHERE sha256 IN (${orphans.results.map(() => '?').join(',')}) AND scope = 'dm'`
	)
		.bind(...orphans.results.map((o) => o.sha256))
		.run();
	return orphans.results.length;
}

/** GIPHY GIFs are links to GIPHY, not stored files: they never expire and never block packing. */
const isGiphy = (sha: string) => sha.startsWith('giphy:');

/** One archived message, as stored inside a block (short keys keep blocks small). */
type Packed = {
	s: number; // seq
	u: string | null; // sender
	k: 'text' | 'image' | 'system';
	t: string | null; // text
	r?: string | null; // reply to (message id, shown as a quote only while it's live)
	a?: string | null; // image alt text (the image itself has expired by now)
	c: number; // created_at
	e?: 1; // edited
	d?: 1; // deleted for everyone
	g?: string; // a GIF from the Cleed GIF set (media key)
	h?: string[]; // members who deleted it for themselves
};

async function gzip(text: string): Promise<Uint8Array> {
	const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
	return new Uint8Array(await new Response(stream).arrayBuffer());
}
async function gunzip(bytes: Uint8Array): Promise<string> {
	const stream = new Blob([bytes as BlobPart])
		.stream()
		.pipeThrough(new DecompressionStream('gzip'));
	return new Response(stream).text();
}

/** Packs the oldest run of 90+ day old messages of one conversation into a block. */
export async function compactDms(env: Env, now = Date.now()) {
	const cutoff = now - DM_ARCHIVE_AFTER_MS;
	const pick = await env.DB.prepare(
		`SELECT conversation_id FROM dm_messages INDEXED BY dm_messages_created
		  WHERE created_at < ? ORDER BY created_at LIMIT 1`
	)
		.bind(cutoff)
		.first<{ conversation_id: string }>();
	if (!pick) return { dmArchived: 0 };
	const rows = (
		await env.DB.prepare(
			`SELECT id, seq, sender_id, kind, body_enc, reply_to, media_sha, media_alt, edited_at, deleted_at, created_at
			   FROM dm_messages INDEXED BY dm_messages_seq
			  WHERE conversation_id = ? ORDER BY seq LIMIT ${DM_ARCHIVE_BLOCK}`
		)
			.bind(pick.conversation_id)
			.all<{
				id: string;
				seq: number;
				sender_id: string | null;
				kind: Packed['k'];
				body_enc: string | null;
				reply_to: string | null;
				media_sha: string | null;
				media_alt: string | null;
				edited_at: number | null;
				deleted_at: number | null;
				created_at: number;
			}>()
	).results;
	const shas = [...new Set(rows.map((r) => r.media_sha).filter((x): x is string => !!x))];
	const library = new Set(
		shas.length
			? (
					await env.DB.prepare(
						`SELECT sha256 FROM gif_library WHERE sha256 IN (${shas.map(() => '?').join(',')})`
					)
						.bind(...shas)
						.all<{ sha256: string }>()
				).results.map((g) => g.sha256)
			: []
	);
	// Stop at the first message that is too new, or still has a chat photo (not expired yet).
	const run: typeof rows = [];
	for (const r of rows) {
		if (
			r.created_at >= cutoff ||
			(r.media_sha && !library.has(r.media_sha) && !isGiphy(r.media_sha))
		)
			break;
		run.push(r);
	}
	if (!run.length) return { dmArchived: 0 };
	const ids = run.map((r) => r.id);
	const hidden = await env.DB.prepare(
		`SELECT message_id, user_id FROM dm_hidden INDEXED BY dm_hidden_message
		  WHERE message_id IN (${ids.map(() => '?').join(',')})`
	)
		.bind(...ids)
		.all<{ message_id: string; user_id: string }>();
	const packed: Packed[] = [];
	for (const r of run) {
		const h = hidden.results.filter((x) => x.message_id === r.id).map((x) => x.user_id);
		packed.push({
			s: r.seq,
			u: r.sender_id,
			k: r.kind,
			t:
				r.body_enc && !r.deleted_at
					? await decrypt(r.body_enc, env.DATA_KEY).catch(() => null)
					: null,
			...(r.deleted_at ? { d: 1 as const } : {}),
			...(r.media_sha && !r.deleted_at ? { g: r.media_sha } : {}),
			...(r.reply_to ? { r: r.reply_to } : {}),
			...(r.media_alt ? { a: r.media_alt } : {}),
			c: r.created_at,
			...(r.edited_at ? { e: 1 as const } : {}),
			...(h.length ? { h } : {})
		});
	}
	const data = await encryptBytes(await gzip(JSON.stringify(packed)), env.DATA_KEY);
	const first = run[0]!;
	const last = run[run.length - 1]!;
	await env.DB.batch([
		env.DB.prepare(
			`INSERT OR REPLACE INTO dm_archives (conversation_id, from_seq, to_seq, count, data_enc, created_at)
			 VALUES (?, ?, ?, ?, ?, ?)`
		).bind(pick.conversation_id, first.seq, last.seq, run.length, data, now),
		env.DB.prepare(
			`DELETE FROM dm_messages WHERE conversation_id = ? AND seq BETWEEN ? AND ?`
		).bind(pick.conversation_id, first.seq, last.seq)
	]);
	return { dmArchived: run.length };
}

export type ArchivedMessage = Packed;

/** The archive block that ends just before `beforeSeq` (or the newest one), unpacked. */
export async function archiveBefore(
	env: Env,
	db: Db,
	conversationId: string,
	beforeSeq: number | null,
	afterSeq: number
): Promise<{ messages: Packed[]; fromSeq: number } | null> {
	const row = await db.first<{ from_seq: number; data_enc: string }>(
		`SELECT from_seq, data_enc FROM dm_archives
		  WHERE conversation_id = ? AND to_seq > ? ${beforeSeq !== null ? 'AND to_seq < ?' : ''}
		  ORDER BY to_seq DESC LIMIT 1`,
		conversationId,
		afterSeq,
		...(beforeSeq !== null ? [beforeSeq] : [])
	);
	if (!row) return null;
	const json = await gunzip(await decryptBytes(row.data_enc, env.DATA_KEY));
	const messages = (JSON.parse(json) as Packed[]).filter(
		(m) => m.s > afterSeq && (beforeSeq === null || m.s < beforeSeq)
	);
	return { messages, fromSeq: row.from_seq };
}
