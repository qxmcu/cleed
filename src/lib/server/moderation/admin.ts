import { ulid } from '../../shared/ulid.ts';
import { AI_MARK_THRESHOLD } from '../../shared/ai-marks.ts';
import { postUrl } from '../content/posts.ts';
import { jobRuns } from '../job-runs.ts';
import type { SessionUser } from '../auth/session.ts';
import { testFeedFetch, urlAllowed } from '../content/unfurl.ts';
import { Db } from '../db.ts';
import { guardTarget, requireFounder } from './founder.ts';
import { ApiError, errors } from '../errors.ts';
import { audit, requireAdmin } from './cases.ts';
import { cloudUsage } from './metrics.ts';
import { DAY } from './policy.ts';
import { storageKind, uploadsEnabled } from '../media/store.ts';
import { B2_DAILY_BUDGET, STORAGE_PAUSE_BYTES, storageUsage, uploadPause } from '../media/usage.ts';

export const ADMIN_SECTIONS = [
	{ path: '', title: 'Dashboard' },
	{ path: 'queue', title: 'Queue' },
	{ path: 'users', title: 'Users' },
	{ path: 'communities', title: 'Communities' },
	{ path: 'news-sources', title: 'News sources' },
	{ path: 'grievances', title: 'Grievances and legal' },
	{ path: 'controls', title: 'Controls' }
] as const;

const FLAGS = ['viral_mode', 'signup_paused'];
const THRESHOLDS = [
	'spam',
	'zero_effort',
	'self_promo',
	'personal_attack',
	'wrong_flair',
	'mature',
	'doxxing'
];
const LISTS = ['blocked_hosts', 'swear_words', 'slur_words'];
const safeKeys = /^[a-z][a-z0-9_]{0,39}$/;

function text(raw: unknown, max: number) {
	if (typeof raw !== 'string' || !raw.trim() || raw.trim().length > max) throw errors.badRequest();
	return raw.trim();
}

const ANALYTICS_KEYS = new Set(['worker_requests', 'd1_rows_read', 'd1_rows_written']);

// How often each scheduled job runs, in minutes (workers/cron/schedule.ts, news-ingest.yml).
const JOB_EVERY_MIN: Record<string, number> = {
	'notify-flush': 10,
	'group-notify': 10,
	'grievance-escalate': 15,
	'dm-compact': 15,
	'moderation-recheck': 20,
	'ban-sync': 60,
	'hot-scores': 60,
	'discover-top': 60,
	'daily-reset': 1440,
	'ship-friday': 10080,
	'news-sources': 30
};

export async function dashboard(env: Env, db: Db, now = Date.now()) {
	const date = new Date(now).toISOString().slice(0, 10);
	const patterns = [
		'worker_requests',
		'd1_rows_read',
		'd1_rows_written',
		'kv_writes',
		'ai_neurons',
		'emails_sent',
		'push_failures',
		'signup_completed',
		'first_post',
		'day_7_return'
	];
	const start = Date.parse(date + 'T00:00:00Z');
	const [analytics, funnel, counters] = await Promise.all([
		cloudUsage(env, date, now),
		db.first<{ signups: number; returns: number; emails: number }>(
			`SELECT (SELECT count(*) FROM users WHERE created_at >= ?) AS signups,
			 (SELECT count(*) FROM users u WHERE u.created_at >= ? AND u.created_at < ? AND EXISTS (
				SELECT 1 FROM sessions s WHERE s.user_id = u.id AND s.last_seen >= ?
			 )) AS returns,
			 (SELECT count(*) FROM email_outbox WHERE created_at >= ? AND status = 'sent') AS emails`,
			start,
			start - 7 * DAY,
			start - 6 * DAY,
			start,
			start
		),
		db.all<{ key: string; value: number }>(
			`SELECT key, value FROM counters WHERE key IN (${patterns.map(() => '?').join(',')})`,
			...patterns.map((name) => name + ':' + date)
		)
	]);
	const values = new Map(counters.map(({ key, value }) => [key.split(':')[0], value]));
	for (const [key, count] of Object.entries({
		worker_requests: analytics.requests,
		d1_rows_read: analytics.rowsRead,
		d1_rows_written: analytics.rowsWritten,
		signup_completed: funnel?.signups,
		day_7_return: funnel?.returns,
		emails_sent: funnel?.emails
	})) {
		if (typeof count === 'number' && Number.isFinite(count)) values.set(key, count);
	}
	for (const key of ['first_post', 'push_failures', 'kv_writes', 'ai_neurons']) {
		if (!values.has(key)) values.set(key, 0);
	}
	const limits: [string, string, number | null][] = [
		['worker_requests', 'Worker requests', 100_000],
		['d1_rows_read', 'D1 rows read', 5_000_000],
		['d1_rows_written', 'D1 rows written', 100_000],
		['kv_writes', 'KV writes', 1000],
		['ai_neurons', 'Workers AI Neurons (estimated)', 10_000],
		['emails_sent', 'Emails sent', 100],
		['push_failures', 'Push failures', null],
		['signup_completed', 'Sign-ups', null],
		['first_post', 'First posts', null],
		['day_7_return', 'Day-7 returns', null]
	];
	const queue = await db.first(
		`SELECT (SELECT count(*) FROM posts WHERE status = 'held') + (SELECT count(*) FROM comments WHERE status = 'held') AS held,
		 (SELECT count(*) FROM reports WHERE status = 'open') AS reports,
		 (SELECT count(*) FROM ai_labels WHERE needs_human = 1 AND overturned = 0) AS ai_flags,
		 (SELECT count(*) FROM appeals WHERE status = 'open') AS appeals,
		 (SELECT count(*) FROM appeals WHERE status = 'open' AND created_at < ?) AS appeals_overdue,
		 (SELECT count(*) FROM posts WHERE ai_mark_state = 'open' AND ai_marks >= ${AI_MARK_THRESHOLD}) AS ai_labels`,
		now - 7 * DAY
	);
	// Posts whose AI label waits for a moderator (oldest first; partial index posts_ai_mark_pending).
	const aiLabels = (
		await db.all<{
			id: string;
			slug: string;
			type: string;
			title: string | null;
			ai_marks: number;
		}>(
			`SELECT id, slug, type, title, ai_marks FROM posts
			  WHERE ai_mark_state = 'open' AND ai_marks >= ${AI_MARK_THRESHOLD}
			  ORDER BY created_at, id LIMIT 25`
		)
	).map((p) => ({ url: postUrl(p), title: p.title ?? 'Untitled post', marks: p.ai_marks }));
	const jobs = (await jobRuns(env.DB)).map((j) => ({
		...j,
		// Late: no run for over twice the job's interval (only for jobs on a fixed schedule).
		late: JOB_EVERY_MIN[j.name] ? now - j.last_run > 2 * JOB_EVERY_MIN[j.name]! * 60_000 : false
	}));
	const [usage, pause] = await Promise.all([storageUsage(db, now), uploadPause(db, now)]);
	const storage = {
		kind: storageKind(env),
		uploads: uploadsEnabled(env),
		paused: pause.paused ? pause.reason : null,
		bytes: usage.bytes,
		objects: usage.objects,
		pauseAt: STORAGE_PAUSE_BYTES,
		callsToday: usage.callsToday,
		readsToday: usage.readsToday,
		errorsToday: usage.errorsToday,
		budget: B2_DAILY_BUDGET
	};
	return {
		date,
		queue,
		jobs,
		aiLabels,
		storage,
		usage: limits.map(([key, name, limit]) => ({
			name,
			limit,
			value: values.get(key) ?? null,
			// Cloudflare analytics cards need CF_ANALYTICS_TOKEN, CF_ACCOUNT_ID and CF_D1_DATABASE_ID.
			notConfigured: !analytics.configured && ANALYTICS_KEYS.has(key)
		}))
	};
}

export async function controls(db: Db) {
	const [values, rubrics] = await Promise.all([
		db.all<{ key: string; value: string }>(
			'SELECT key, value FROM moderation_controls ORDER BY key LIMIT 25'
		),
		db.all<{ id: string; prompt: string; created_at: number }>(
			'SELECT id, prompt, created_at FROM moderation_rubrics ORDER BY id DESC LIMIT 25'
		)
	]);
	return { values, rubrics };
}

export async function saveControl(
	env: Env,
	actor: SessionUser,
	input: Record<string, unknown>,
	now = Date.now()
) {
	requireAdmin(actor);
	const key = text(input.key, 40);
	const reason = text(input.reason, 1000);
	let value = input.value;
	const statements: D1PreparedStatement[] = [];
	if (FLAGS.includes(key)) {
		if (typeof value !== 'boolean') throw errors.badRequest();
	} else if (LISTS.includes(key)) {
		if (
			!Array.isArray(value) ||
			value.length > 250 ||
			value.some((word) => typeof word !== 'string' || !word.trim() || word.length > 100)
		)
			throw errors.badRequest();
		value = [...new Set(value.map((word: string) => word.trim().toLowerCase().replace(/\.$/, '')))];
	} else if (key === 'thresholds' || key === 'feature_flags') {
		if (
			!value ||
			typeof value !== 'object' ||
			Array.isArray(value) ||
			Object.keys(value).length > 25
		)
			throw errors.badRequest();
		for (const [name, setting] of Object.entries(value)) {
			if (
				key === 'thresholds' &&
				(!THRESHOLDS.includes(name) || typeof setting !== 'number' || setting < 0.9 || setting > 1)
			)
				throw errors.badRequest();
			if (key === 'feature_flags' && (!safeKeys.test(name) || typeof setting !== 'boolean'))
				throw errors.badRequest();
		}
	} else if (key === 'announcement') {
		if (typeof value !== 'string' || value.length > 300) throw errors.badRequest();
	} else if (key === 'rubric') {
		if (
			value !== null &&
			!(await new Db(env.DB).first(
				'SELECT id FROM moderation_rubrics WHERE id = ?',
				text(value, 26)
			))
		)
			throw errors.notFound();
	} else if (key === 'rubric_prompt') {
		const prompt = text(value, 3000);
		const id = ulid(now);
		statements.push(
			env.DB.prepare(
				'INSERT INTO moderation_rubrics (id, prompt, created_at) VALUES (?, ?, ?)'
			).bind(id, prompt, now)
		);
		value = id;
	} else {
		throw errors.badRequest();
	}
	statements.push(
		env.DB.prepare(
			`INSERT INTO moderation_controls (key, value) VALUES (?, ?)
			ON CONFLICT(key) DO UPDATE SET value = excluded.value`
		).bind(key === 'rubric_prompt' ? 'rubric' : key, JSON.stringify(value)),
		audit(env, actor.id, 'controls:' + key, 'update_controls', null, reason, now)
	);
	await env.DB.batch(statements);
	return { ok: true };
}

export async function changeUser(
	env: Env,
	actor: SessionUser,
	id: string,
	input: Record<string, unknown>,
	now = Date.now()
) {
	requireAdmin(actor);
	const reason = text(input.reason, 1000);
	const db = new Db(env.DB);
	const target = await db.first<{ id: string; role: string; is_founder: number }>(
		'SELECT id, role, is_founder FROM users WHERE id = ?',
		id
	);
	if (!target) throw errors.notFound();
	const operation = input.operation;
	// Founder protection: only the founder changes who is an admin, the founder can't be demoted
	// by anyone, and other admins can't change the founder's account at all.
	if (operation === 'grant_admin' || operation === 'revoke_admin') await requireFounder(db, actor);
	if (operation === 'revoke_admin' && target.is_founder)
		throw new ApiError(403, 'founder_protected', 'The founder always stays an admin.');
	await guardTarget(db, actor, target, operation !== 'revoke_session' || target.id !== actor.id);
	let edit: D1PreparedStatement;
	switch (operation) {
		case 'revoke_session':
			edit = env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND id = ?').bind(
				id,
				text(input.session, 100)
			);
			break;
		case 'grant_builder':
		case 'revoke_builder':
			edit = env.DB.prepare(
				'UPDATE users SET is_builder = ?, builder_method = ? WHERE id = ?'
			).bind(
				operation === 'grant_builder' ? 1 : 0,
				operation === 'grant_builder' ? 'manual' : null,
				id
			);
			break;
		case 'grant_admin':
			edit = env.DB.prepare(
				"UPDATE users SET role = 'admin' WHERE id = ? AND status = 'active'"
			).bind(id);
			break;
		case 'revoke_admin':
			edit = env.DB.prepare(
				`UPDATE users SET role = 'member' WHERE id = ? AND role = 'admin'
				AND EXISTS (SELECT 1 FROM users WHERE role = 'admin' AND status = 'active' AND id != ?)`
			).bind(id, id);
			break;
		default:
			throw errors.badRequest();
	}
	const [changed] = await env.DB.batch([
		edit,
		env.DB.prepare(
			`INSERT INTO moderation_actions (id, actor_id, target, action, reason, created_at)
			SELECT ?, ?, ?, ?, ?, ? WHERE changes() > 0`
		).bind(ulid(now), actor.id, 'user:' + id, operation, reason, now)
	]);
	if (!changed?.meta.changes)
		throw new ApiError(409, 'user_conflict', 'That change could not be made.');
	return { ok: true };
}

export async function communityChange(
	env: Env,
	actor: SessionUser,
	id: string,
	input: Record<string, unknown>,
	now = Date.now()
) {
	requireAdmin(actor);
	const reason = text(input.reason, 1000);
	const db = new Db(env.DB);
	const row = await db.first<{ owner_id: string | null }>(
		'SELECT owner_id FROM communities WHERE id = ?',
		id
	);
	if (!row) throw errors.notFound();
	const op = input.operation;
	const statements: D1PreparedStatement[] = [];
	if (op === 'archive' || op === 'remove_community') {
		statements.push(
			env.DB.prepare('UPDATE communities SET archived = 1, archived_at = ? WHERE id = ?').bind(
				now,
				id
			)
		);
	} else if (op === 'add_mod' || op === 'remove_mod' || op === 'transfer_ownership') {
		// Removing a mod works whatever their account status, so a banned or cooling-off mod can
		// be taken off the list (L11). Adding a mod or an owner needs an active account.
		const other = await db.first<{ id: string; role: string }>(
			`SELECT id, role FROM users WHERE handle = ? ${op === 'remove_mod' ? '' : "AND status = 'active'"}`,
			text(input.handle, 40)
		);
		if (!other) throw errors.notFound();
		if (op === 'remove_mod') await guardTarget(db, actor, other, false);
		if (op === 'transfer_ownership' && row.owner_id)
			await guardTarget(db, actor, { id: row.owner_id, role: 'member' }, false);
		if (op === 'remove_mod') {
			if (other.id === row.owner_id) throw errors.badRequest();
			statements.push(
				env.DB.prepare(
					'DELETE FROM community_mods WHERE community_id = ? AND user_id = ? AND is_owner = 0'
				).bind(id, other.id)
			);
		} else if (op === 'add_mod') {
			const count = await db.first<{ n: number }>(
				'SELECT count(*) AS n FROM community_mods WHERE community_id = ? AND is_owner = 0',
				id
			);
			if ((count?.n ?? 0) >= 5)
				throw new ApiError(409, 'mod_limit', 'The community already has five moderators.');
			statements.push(
				env.DB.prepare(
					'INSERT OR IGNORE INTO community_mods (community_id, user_id) VALUES (?, ?)'
				).bind(id, other.id)
			);
		} else {
			statements.push(
				env.DB.prepare(
					'UPDATE community_mods SET is_owner = 0 WHERE community_id = ? AND is_owner = 1'
				).bind(id),
				env.DB.prepare(
					`INSERT INTO community_mods (community_id, user_id, is_owner) VALUES (?, ?, 1)
					ON CONFLICT(community_id, user_id) DO UPDATE SET is_owner = 1`
				).bind(id, other.id),
				env.DB.prepare('UPDATE communities SET owner_id = ? WHERE id = ?').bind(other.id, id)
			);
		}
	} else throw errors.badRequest();
	statements.push(
		env.DB.prepare(
			`INSERT INTO moderation_actions (id, actor_id, target, community_id, action, reason, created_at)
		VALUES (?, ?, ?, ?, ?, ?, ?)`
		).bind(ulid(now), actor.id, 'community:' + id, id, op, reason, now)
	);
	await env.DB.batch(statements);
	return { ok: true };
}

export async function saveSource(
	env: Env,
	actor: SessionUser,
	input: Record<string, unknown>,
	now = Date.now()
) {
	requireAdmin(actor);
	const reason = text(input.reason, 1000);
	const id = typeof input.id === 'string' && input.id ? text(input.id, 80) : ulid(now);
	const op = input.operation;
	let statement: D1PreparedStatement;
	if (op === 'test_fetch') {
		const row = await new Db(env.DB).first<{ url: string }>(
			'SELECT url FROM news_sources WHERE id = ?',
			id
		);
		if (!row) throw errors.notFound();
		const result = await testFeedFetch(env, row.url);
		statement = env.DB.prepare(
			'UPDATE news_sources SET last_fetch_at = ?, last_fetch_status = ? WHERE id = ?'
		).bind(now, result ? 'ok' : 'failed', id);
	} else {
		const url = urlAllowed(text(input.url, 500));
		if (!url || !['A', 'B'].includes(String(input.tier)) || typeof input.enabled !== 'boolean')
			throw errors.badRequest();
		statement = env.DB.prepare(
			`INSERT INTO news_sources (id, name, url, tier, licence, topic, enabled) VALUES (?, ?, ?, ?, ?, ?, ?)
			 ON CONFLICT(id) DO UPDATE SET name = excluded.name, url = excluded.url, tier = excluded.tier,
				 licence = excluded.licence, topic = excluded.topic, enabled = excluded.enabled`
		).bind(
			id,
			text(input.name, 100),
			url.href,
			input.tier,
			text(input.licence, 250),
			text(input.topic, 80),
			input.enabled ? 1 : 0
		);
	}
	await env.DB.batch([
		statement,
		audit(
			env,
			actor.id,
			'news_source:' + id,
			op === 'test_fetch' ? 'test_news_source' : 'save_news_source',
			null,
			reason,
			now
		)
	]);
	return { id };
}

export async function changeGrievance(
	env: Env,
	actor: SessionUser,
	id: string,
	input: Record<string, unknown>,
	now = Date.now()
) {
	requireAdmin(actor);
	const reason = text(input.reason, 1000);
	const op = input.operation;
	if (op !== 'acknowledge' && op !== 'resolve') throw errors.badRequest();
	const column = op === 'acknowledge' ? 'ack_at' : 'resolved_at';
	const [updated] = await env.DB.batch([
		env.DB.prepare(`UPDATE grievances SET ${column} = ? WHERE id = ? AND ${column} IS NULL`).bind(
			now,
			id
		),
		env.DB.prepare(
			`INSERT INTO moderation_actions (id, actor_id, target, action, reason, created_at)
			SELECT ?, ?, ?, ?, ?, ? WHERE changes() > 0`
		).bind(ulid(now), actor.id, 'grievance:' + id, op, reason, now)
	]);
	if (!updated?.meta.changes)
		throw new ApiError(409, 'grievance_conflict', 'This grievance has already changed.');
	return { ok: true };
}

export function grievances(db: Db, cursor: number) {
	return db.all<Record<string, string | number | null>>(
		`SELECT id, type, target_url, description, received_at, ack_at, resolved_at, deadline
		 FROM grievances INDEXED BY grievances_deadline WHERE deadline >= ?
		 ORDER BY resolved_at IS NOT NULL, deadline, id LIMIT 25`,
		cursor || Date.now() - 90 * DAY
	);
}
