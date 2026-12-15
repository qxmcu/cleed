// Keeps image storage inside Backblaze's free tier: a stored-bytes total, today's B2 calls, the
// per-member upload limits and the automatic pause. Everything is a row in `counters` (D1), so
// no KV writes; date keys are UTC days because Backblaze resets its daily caps at 00:00 GMT.
import type { Db } from '../db.ts';

/** Uploads pause above this much stored (the free tier is 10 GB). */
export const STORAGE_PAUSE_BYTES = 8 * 1024 ** 3;
/** Per member: images a day (admins are exempt; the GIF set needs more). */
export const DAILY_UPLOADS = 30;
/**
 * Per member: images in total, growing with Craft rank (builds shipped and helpful reviews), so
 * active builders don't run into it. Unknown ranks get the Apprentice figure.
 */
export const TOTAL_UPLOADS_BY_RANK: Record<string, number> = {
	apprentice: 300,
	maker: 600,
	craftsperson: 1000,
	master: 1500
};
export const TOTAL_UPLOADS = TOTAL_UPLOADS_BY_RANK.apprentice!;
const TOTAL_UPLOADS_MAX = Math.max(...Object.values(TOTAL_UPLOADS_BY_RANK));
export const totalUploadLimit = (rank: string | null | undefined) =>
	TOTAL_UPLOADS_BY_RANK[rank ?? ''] ?? TOTAL_UPLOADS;
/** Backblaze refusals (other than caps) in one day before uploads pause until 00:00 UTC. */
export const ERROR_PAUSE_AFTER = 5;
/** Daily soft budget shown on the admin card (Backblaze's free daily allowance per class). */
export const B2_DAILY_BUDGET = 2500;

export const utcDay = (now = Date.now()) => new Date(now).toISOString().slice(0, 10);

export const KEYS = {
	bytes: 'media_bytes',
	objects: 'media_objects',
	calls: (day: string) => `b2_calls:${day}`,
	reads: (day: string) => `b2_get:${day}`,
	errors: (day: string) => `b2_errors:${day}`,
	paused: (day: string) => `media_paused:${day}`,
	uploads: (userId: string, day: string) => `uploads:${userId}:${day}`
};

const UPSERT_ADD =
	'INSERT INTO counters (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = value + excluded.value';

/** Counts B2 calls during a request and writes them in one batch at the end. */
export class UsageMeter {
	calls = 0;
	reads = 0;
	count = (op: 'put' | 'get' | 'delete') => {
		this.calls += 1;
		if (op === 'get') this.reads += 1;
	};
	async flush(env: Env, now = Date.now()): Promise<void> {
		if (!this.calls) return;
		const day = utcDay(now);
		const statements = [env.DB.prepare(UPSERT_ADD).bind(KEYS.calls(day), this.calls)];
		if (this.reads) statements.push(env.DB.prepare(UPSERT_ADD).bind(KEYS.reads(day), this.reads));
		this.calls = 0;
		this.reads = 0;
		await env.DB.batch(statements);
	}
}

export type PauseState = { paused: false } | { paused: true; reason: 'full' | 'provider' };

/** Whether uploads are paused now: storage near the free tier, or a refusal from Backblaze today. */
export async function uploadPause(db: Db, now = Date.now()): Promise<PauseState> {
	const day = utcDay(now);
	const rows = await db.all<{ key: string; value: number }>(
		'SELECT key, value FROM counters WHERE key IN (?, ?, ?)',
		KEYS.bytes,
		KEYS.paused(day),
		KEYS.errors(day)
	);
	const get = (k: string) => rows.find((r) => r.key === k)?.value ?? 0;
	if (get(KEYS.bytes) >= STORAGE_PAUSE_BYTES) return { paused: true, reason: 'full' };
	if (get(KEYS.paused(day)) > 0 || get(KEYS.errors(day)) >= ERROR_PAUSE_AFTER)
		return { paused: true, reason: 'provider' };
	return { paused: false };
}

/** Records a Backblaze failure: a cap pauses uploads for the rest of the UTC day at once. */
export async function recordStorageFailure(env: Env, capped: boolean, now = Date.now()) {
	const day = utcDay(now);
	await env.DB.prepare(UPSERT_ADD)
		.bind(capped ? KEYS.paused(day) : KEYS.errors(day), 1)
		.run();
}

/** Stored bytes and objects move with every new or deleted object. */
export function storedDelta(env: Env, bytes: number, objects: number): D1PreparedStatement[] {
	return [
		env.DB.prepare(UPSERT_ADD).bind(KEYS.bytes, bytes),
		env.DB.prepare(UPSERT_ADD).bind(KEYS.objects, objects)
	];
}

/** Per-member limits; null when the upload may go ahead, else the limit that was reached. */
export async function memberLimit(
	db: Db,
	userId: string,
	now = Date.now()
): Promise<'daily' | 'total' | null> {
	const row = await db.first<{ today: number | null; total: number; rank: string | null }>(
		`SELECT (SELECT value FROM counters WHERE key = ?) AS today,
		        (SELECT count(*) FROM (SELECT 1 FROM media_uploads WHERE user_id = ? LIMIT ?)) AS total,
		        (SELECT craft_rank FROM users WHERE id = ?) AS rank`,
		KEYS.uploads(userId, utcDay(now)),
		userId,
		TOTAL_UPLOADS_MAX,
		userId
	);
	if ((row?.today ?? 0) >= DAILY_UPLOADS) return 'daily';
	if ((row?.total ?? 0) >= totalUploadLimit(row?.rank)) return 'total';
	return null;
}

export function countMemberUpload(env: Env, userId: string, now = Date.now()) {
	return env.DB.prepare(UPSERT_ADD).bind(KEYS.uploads(userId, utcDay(now)), 1);
}

/** Admin card figures. */
export async function storageUsage(db: Db, now = Date.now()) {
	const day = utcDay(now);
	const rows = await db.all<{ key: string; value: number }>(
		'SELECT key, value FROM counters WHERE key IN (?, ?, ?, ?, ?, ?)',
		KEYS.bytes,
		KEYS.objects,
		KEYS.calls(day),
		KEYS.reads(day),
		KEYS.errors(day),
		KEYS.paused(day)
	);
	const get = (k: string) => rows.find((r) => r.key === k)?.value ?? 0;
	return {
		bytes: Math.max(0, get(KEYS.bytes)),
		objects: Math.max(0, get(KEYS.objects)),
		callsToday: get(KEYS.calls(day)),
		readsToday: get(KEYS.reads(day)),
		errorsToday: get(KEYS.errors(day)),
		pausedToday: get(KEYS.paused(day)) > 0 || get(KEYS.errors(day)) >= ERROR_PAUSE_AFTER
	};
}
