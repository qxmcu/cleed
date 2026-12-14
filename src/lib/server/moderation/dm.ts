// Moderator access to direct messages: only through a report, and only to the copies the report
// took (the reported messages and the ones before them). Each opening is written to the modlog,
// without any message text.
import type { Db } from '../db.ts';
import type { SessionUser } from '../auth/session.ts';
import { errors } from '../errors.ts';
import { decrypt } from '../crypto.ts';
import { ulid } from '../../shared/ulid.ts';

const ID = /^[0-9A-HJKMNP-TV-Z]{26}$/;

type ReportRow = {
	id: string;
	reason: string;
	note: string | null;
	reporter_id: string | null;
	status: string;
	priority: number;
	created_at: number;
};

export async function dmReportSummary(db: Db, key: string) {
	const conversationId = key.slice(3);
	if (!ID.test(conversationId)) throw errors.notFound();
	const [reports, conversation] = await Promise.all([
		db.all<ReportRow>(
			`SELECT id, reason, note, reporter_id, status, priority, created_at FROM reports INDEXED BY reports_target
			  WHERE target = ? ORDER BY created_at DESC LIMIT 25`,
			key
		),
		db.first<{ pair_key: string; teen: string; trusted_id: string | null; state: string }>(
			'SELECT pair_key, teen, trusted_id, state FROM dm_conversations WHERE id = ?',
			conversationId
		)
	]);
	if (!reports.length) throw errors.notFound();
	// A direct chat's people come from its pair key; a group's are the people in the reported
	// messages and the reporters (7·L9).
	const group = conversation?.pair_key.startsWith('group:') ?? false;
	const ids = group
		? [
				...new Set([
					...(
						await db.all<{ sender_id: string }>(
							`SELECT DISTINCT sender_id FROM dm_report_evidence
							  WHERE report_id IN (${reports.map(() => '?').join(',')}) AND sender_id IS NOT NULL LIMIT 20`,
							...reports.map((r) => r.id)
						)
					).map((r) => r.sender_id),
					...reports.map((r) => r.reporter_id).filter((x): x is string => !!x)
				])
			].slice(0, 20)
		: (conversation?.pair_key.split(':') ?? []);
	const people = ids.length
		? await db.all<{
				id: string;
				handle: string;
				display_name: string;
				age_band: string | null;
				status: string;
			}>(
				`SELECT id, handle, display_name, age_band, status FROM users WHERE id IN (${ids.map(() => '?').join(',')})`,
				...ids
			)
		: [];
	const evidence = await db.first<{ n: number }>(
		`SELECT count(*) AS n FROM dm_report_evidence WHERE report_id IN (${reports.map(() => '?').join(',')})`,
		...reports.map((r) => r.id)
	);
	return {
		kind: 'dm' as const,
		key,
		conversationId,
		teen: conversation?.teen ?? 'none',
		trusted: !!conversation?.trusted_id,
		reports: reports.map((r) => ({
			id: r.id,
			reason: r.reason,
			note: r.note,
			byAi: r.reporter_id === null,
			byMember: r.reporter_id,
			status: r.status,
			priority: r.priority,
			createdAt: r.created_at
		})),
		people: people.map((p) => ({
			id: p.id,
			handle: p.handle,
			name: p.display_name,
			teen: p.age_band === '14-17',
			status: p.status
		})),
		evidenceCount: evidence?.n ?? 0
	};
}

/** Opens the reported copies. Logged in the modlog as "dm_access" with no content. */
export async function openDmEvidence(
	env: Env,
	db: Db,
	admin: SessionUser,
	conversationId: string,
	now = Date.now()
) {
	if (!ID.test(conversationId)) throw errors.notFound();
	const key = `dm:${conversationId}`;
	const reports = await db.all<{ id: string }>(
		'SELECT id FROM reports INDEXED BY reports_target WHERE target = ? ORDER BY created_at DESC LIMIT 25',
		key
	);
	if (!reports.length) throw errors.notFound();
	const rows = await db.all<{
		message_id: string;
		sender_id: string | null;
		body_enc: string | null;
		kind: string;
		reported: number;
		created_at: number;
	}>(
		`SELECT message_id, sender_id, body_enc, kind, max(reported) AS reported, created_at FROM dm_report_evidence
		  WHERE report_id IN (${reports.map(() => '?').join(',')}) GROUP BY message_id ORDER BY created_at LIMIT 100`,
		...reports.map((r) => r.id)
	);
	await db.run(
		`INSERT INTO moderation_actions (id, actor_id, target, action, reason, created_at) VALUES (?, ?, ?, 'dm_access', ?, ?)`,
		ulid(now),
		admin.id,
		key,
		`Opened ${rows.length} reported message copies`,
		now
	);
	const messages = [];
	for (const r of rows) {
		const text = r.body_enc ? await decrypt(r.body_enc, env.DATA_KEY).catch(() => null) : null;
		messages.push({
			id: r.message_id,
			senderId: r.sender_id,
			kind: r.kind,
			text,
			reported: !!r.reported,
			createdAt: r.created_at
		});
	}
	return { messages };
}

/** Dismiss the reports, or remove the reported messages for both people. Both are logged. */
export async function decideDm(
	env: Env,
	db: Db,
	admin: SessionUser,
	conversationId: string,
	body: { action?: unknown; reason?: unknown },
	now = Date.now()
) {
	if (!ID.test(conversationId)) throw errors.notFound();
	const key = `dm:${conversationId}`;
	const action = body.action === 'remove' ? 'remove' : body.action === 'dismiss' ? 'approve' : null;
	if (!action) throw errors.badRequest();
	const reason =
		typeof body.reason === 'string' && body.reason.trim()
			? body.reason.trim().slice(0, 300)
			: action === 'remove'
				? 'Removed reported messages.'
				: 'Reviewed by a moderator.';
	const open = await db.all<{ id: string }>(
		"SELECT id FROM reports INDEXED BY reports_target WHERE target = ? AND status = 'open' LIMIT 25",
		key
	);
	if (!open.length) throw errors.notFound();
	const marks = open.map(() => '?').join(',');
	const statements = [
		env.DB.prepare(`UPDATE reports SET status = ? WHERE id IN (${marks})`).bind(
			action === 'remove' ? 'actioned' : 'dismissed',
			...open.map((r) => r.id)
		),
		env.DB.prepare(
			'INSERT INTO moderation_actions (id, actor_id, target, action, reason, created_at) VALUES (?, ?, ?, ?, ?, ?)'
		).bind(ulid(now), admin.id, key, action, reason, now)
	];
	if (action === 'remove')
		statements.push(
			env.DB.prepare('UPDATE dm_conversations SET version = version + 1 WHERE id = ?').bind(
				conversationId
			),
			env.DB.prepare(
				`UPDATE dm_messages SET body_enc = NULL, media_sha = NULL, link_meta = NULL, deleted_at = ?,
				   version = (SELECT version FROM dm_conversations WHERE id = ?)
				 WHERE conversation_id = ? AND deleted_at IS NULL AND id IN (
				   SELECT message_id FROM dm_report_evidence WHERE reported = 1 AND report_id IN (${marks}))`
			).bind(now, conversationId, conversationId, ...open.map((r) => r.id))
		);
	await env.DB.batch(statements);
	return { ok: true };
}
