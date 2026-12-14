import { b64url } from '../keys.ts';
import { decodeCursor, encodeCursor } from '../content/feed.ts';
import { REPORT_REASONS } from '../../shared/reports.ts';
import { PUBLIC_DECISIONS_SQL, PUBLIC_LOG_SQL } from '../../shared/policy.ts';
import type { SessionUser } from '../auth/session.ts';
import type { Db } from '../db.ts';
import { errors } from '../errors.ts';
import { contentTarget } from './review.ts';
import { DAY, SEVERE_RULES } from './policy.ts';

const SIZE = 25;
const PUBLIC_RULES = new Set<string>([...REPORT_REASONS.map(({ id }) => id), ...SEVERE_RULES]);

type Label = {
	id: string;
	labels: string;
	model: string;
	rubric_version: string | null;
	reason: string | null;
	confidence: number | null;
	suggested_flair: string | null;
	needs_human: number;
	overturned: number;
};

export async function privateLabels(
	db: Db,
	target: string,
	me: SessionUser | null,
	author: string | null,
	community: string | null,
	version: number
) {
	if (!me) return undefined;
	const moderator =
		me.role === 'admin' ||
		!!(
			community &&
			(await db.first(
				'SELECT 1 FROM community_mods WHERE community_id = ? AND user_id = ?',
				community,
				me.id
			))
		);
	if (me.id !== author && !moderator) return undefined;
	return privateLabelRows(db, target, version);
}

export type PrivateLabel = Omit<Label, 'labels'> & { labels: string[] };

export async function privateLabelRows(
	db: Db,
	target: string,
	version: number
): Promise<PrivateLabel[]> {
	const rows = await db.all<Label>(
		`SELECT id, labels, model, rubric_version, reason, confidence, suggested_flair, needs_human, overturned
		 FROM ai_labels WHERE target = ? AND content_version = ? AND overturned = 0 ORDER BY id DESC LIMIT 5`,
		target,
		version
	);
	return rows.flatMap(({ labels, ...row }) => {
		const values = JSON.parse(labels) as string[];
		return values.length || row.needs_human ? [{ ...row, labels: values }] : [];
	});
}

type QueueRow = {
	id: string;
	target: string;
	kind: string;
	created_at: number;
	deadline: number | null;
};
export const QUEUE_TYPES = ['held', 'report', 'ai', 'appeal', 'confirmation', 'legal'] as const;

function queueCursor(value: string | null) {
	if (!value || value.length > 100) return null;
	try {
		const [stamp, key] = new TextDecoder().decode(b64url.decode(value)).split('|');
		const time = Number(stamp);
		return Number.isSafeInteger(time) && key && /^[a-z]+:[A-Z0-9]{26}$/.test(key)
			? { k: time, id: key }
			: null;
	} catch {
		return null;
	}
}

export async function queue(db: Db, params: URLSearchParams) {
	const kind = params.get('type') || null;
	const cursor = queueCursor(params.get('cursor'));
	const from = params.get('age') === 'day' ? Date.now() - DAY : 0;
	const sources = [
		{
			kind: 'held',
			sql: "SELECT id, 'post:' || id AS target, created_at, NULL AS deadline FROM posts WHERE status = 'held'"
		},
		{
			kind: 'held',
			sql: "SELECT id, 'comment:' || id AS target, created_at, NULL AS deadline FROM comments WHERE status = 'held'"
		},
		{
			kind: 'report',
			sql: "SELECT id, target, created_at, NULL AS deadline FROM reports WHERE status = 'open'"
		},
		{
			kind: 'ai',
			sql: 'SELECT id, target, created_at, NULL AS deadline FROM ai_labels WHERE needs_human = 1 AND overturned = 0'
		},
		{
			kind: 'appeal',
			sql: "SELECT id, 'case:' || action_id AS target, created_at, created_at + 604800000 AS deadline FROM appeals WHERE status = 'open'"
		},
		{
			kind: 'confirmation',
			sql: "SELECT id, 'case:' || id AS target, confirm_by - 86400000 AS created_at, confirm_by AS deadline FROM moderation_cases WHERE confirm_by IS NOT NULL AND confirmed_at IS NULL AND lifted_at IS NULL"
		},
		{
			kind: 'legal',
			sql: "SELECT id, 'grievance:' || id AS target, received_at AS created_at, deadline FROM grievances WHERE resolved_at IS NULL"
		}
	];
	const items = (
		await db.batchAll<QueueRow>(
			sources
				.filter((source) => !kind || source.kind === kind)
				.map((source) => ({
					sql: `SELECT *, ? AS kind FROM (${source.sql}) WHERE created_at >= ?
				${cursor ? "AND (created_at, ? || ':' || id) > (?, ?)" : ''}
				ORDER BY created_at, id LIMIT ?`,
					params: [
						source.kind,
						from,
						...(cursor ? [source.kind, cursor.k, cursor.id] : []),
						SIZE + 1
					]
				}))
		)
	)
		.flat()
		.sort(
			(a, b) =>
				a.created_at - b.created_at || (a.kind + ':' + a.id).localeCompare(b.kind + ':' + b.id)
		);

	const last = items[SIZE - 1];
	return {
		items: items.slice(0, SIZE),
		cursor:
			items.length > SIZE && last
				? encodeCursor({ k: last.created_at, id: last.kind + ':' + last.id })
				: null
	};
}

export async function queueItem(db: Db, admin: SessionUser, key: string) {
	if (key.startsWith('case:')) {
		const decision = await db.first(
			`SELECT m.id, m.action, m.rule, m.reason, m.target, c.evidence_summary, c.confirm_by, c.confirmed_at, c.lifted_at,
			 a.text AS appeal_text, a.link AS appeal_link, a.status AS appeal_status
			 FROM moderation_cases c JOIN moderation_actions m ON m.id = c.id LEFT JOIN appeals a ON a.action_id = c.id
			 WHERE c.id = ?`,
			key.slice(5)
		);
		if (!decision) throw errors.notFound();
		return { kind: 'case' as const, decision };
	}

	const target = contentTarget(key);
	if (!target) {
		const reports = await db.all(
			'SELECT id, reason, note, weight, status, created_at FROM reports WHERE target = ? ORDER BY created_at DESC LIMIT 25',
			key
		);
		if (!reports.length) throw errors.notFound();
		return { kind: 'report' as const, reports: records(reports), target: key };
	}
	const content = await db.first<{
		title: string | null;
		body: string;
		status: string;
		moderation_version: number;
		author_id: string | null;
		community_id: string | null;
		created_at: number;
	}>(
		target.type === 'post'
			? 'SELECT title, body, status, moderation_version, author_id, community_id, created_at FROM posts WHERE id = ?'
			: `SELECT NULL AS title, c.body, c.status, c.moderation_version, c.author_id, p.community_id, c.created_at
				FROM comments c JOIN posts p ON p.id = c.post_id WHERE c.id = ?`,
		target.id
	);
	if (!content) throw errors.notFound();
	const [labels, reports, revisions, author] = await Promise.all([
		privateLabels(
			db,
			key,
			admin,
			content.author_id,
			content.community_id,
			content.moderation_version
		),
		db.all(
			'SELECT id, reason, note, weight, status, created_at FROM reports WHERE target = ? ORDER BY created_at DESC LIMIT 25',
			key
		),
		target.type === 'post'
			? db.all(
					'SELECT id, title, body, created_at FROM post_revisions WHERE post_id = ? ORDER BY created_at DESC LIMIT 25',
					target.id
				)
			: [],
		content.author_id ? userDetail(db, content.author_id) : null
	]);
	return {
		kind: 'content' as const,
		content,
		labels,
		reports: records(reports),
		revisions: records(revisions),
		author,
		target: key
	};
}

type Cell = string | number | null;
type RecordRow = Record<string, Cell>;
function records(rows: unknown[]) {
	return rows as RecordRow[];
}

export async function userDetail(db: Db, id: string) {
	const user = await db.first<RecordRow>(
		'SELECT id, handle, display_name, status, role, is_builder, karma, created_at FROM users WHERE id = ?',
		id
	);
	if (!user) return null;
	const [providers, sessions, strikes, consents, actions] = await Promise.all([
		db.all(
			'SELECT provider, provider_handle, linked_at FROM identities WHERE user_id = ? ORDER BY linked_at LIMIT 25',
			id
		),
		db.all(
			'SELECT id, device, ip_city, last_seen, expires_at FROM sessions WHERE user_id = ? ORDER BY last_seen DESC LIMIT 25',
			id
		),
		db.all(
			'SELECT action_id, created_at, expires_at FROM strikes WHERE user_id = ? ORDER BY expires_at DESC LIMIT 25',
			id
		),
		db.all(
			'SELECT type, version, action, created_at FROM consents WHERE user_id = ? ORDER BY created_at DESC LIMIT 25',
			id
		),
		db.all(
			`SELECT m.id, m.action, m.rule, m.created_at FROM moderation_cases c
			JOIN moderation_actions m ON m.id = c.id WHERE c.user_id = ? ORDER BY c.id DESC LIMIT 25`,
			id
		)
	]);
	return {
		user,
		providers: records(providers),
		sessions: records(sessions),
		strikes: records(strikes),
		consents: records(consents),
		actions: records(actions)
	};
}

type LogRow = {
	id: string;
	action: string;
	rule: string | null;
	created_at: number;
	ai_flagged: number;
	appeal_status: string | null;
	self_review: number;
};

export async function publicModlog(db: Db, params: URLSearchParams, communityId?: string) {
	const requested = params.get('month');
	const month =
		requested && /^20[0-9]{2}-(0[1-9]|1[0-2])$/.test(requested)
			? requested
			: new Date().toISOString().slice(0, 7);
	const start = Date.parse(month + '-01T00:00:00Z');
	const end = new Date(start);
	end.setUTCMonth(end.getUTCMonth() + 1);
	const action = params.get('action');
	const cursor = decodeCursor(params.get('cursor'));
	const window =
		'm.actor_id IS NOT NULL AND m.created_at >= ? AND m.created_at < ? AND ' +
		(communityId ? 'm.community_id = ?' : '1 = 1');
	// The list shows decisions and appeal outcomes; the figures count decisions only, so an
	// appeal never counts twice and admin housekeeping never counts at all (6·M11).
	const listed = `m.action IN (${PUBLIC_LOG_SQL}) AND ${window}`;
	const scope = `m.action IN (${PUBLIC_DECISIONS_SQL}) AND ${window}`;
	const base = [start, end.valueOf(), ...(communityId ? [communityId] : [])];
	const [rows, stats] = await Promise.all([
		db.all<LogRow>(
			`SELECT m.id, m.action, m.rule, m.created_at, m.ai_flagged, m.appeal_status, m.self_review
			 FROM moderation_actions m WHERE ${listed} AND (? IS NULL OR m.action = ?)
			 ${cursor ? 'AND (m.created_at, m.id) < (?, ?)' : ''}
			 ORDER BY m.created_at DESC, m.id DESC LIMIT ?`,
			...base,
			action,
			action,
			...(cursor ? [cursor.k, cursor.id] : []),
			SIZE + 1
		),
		db.first<{ total: number; flagged: number; overturned: number; median: number | null }>(
			`WITH actions AS (SELECT m.* FROM moderation_actions m WHERE ${scope}),
			  times AS (
				SELECT a.created_at - (SELECT min(b.created_at) FROM ai_labels b WHERE b.target = a.target AND b.created_at <= a.created_at) AS elapsed
				FROM actions a WHERE a.ai_flagged = 1
			  ),
			  ranked AS (
				SELECT elapsed, row_number() OVER (ORDER BY elapsed) AS n, count(*) OVER () AS total FROM times WHERE elapsed IS NOT NULL
			  ),
			  labels AS (
				SELECT count(*) AS appealed, coalesce(sum(appeal_status = 'overturned'), 0) AS overturned
				FROM moderation_actions m WHERE m.action = 'ai_label' AND m.actor_id IS NULL
				AND m.created_at >= ? AND m.created_at < ? AND ${communityId ? '0' : '1'}
			  )
			 SELECT count(*) AS total, coalesce(sum(ai_flagged), 0) + (SELECT appealed FROM labels) AS flagged,
			  coalesce(sum(ai_flagged = 1 AND appeal_status = 'overturned'), 0) + (SELECT overturned FROM labels) AS overturned,
			  (SELECT avg(elapsed) FROM ranked WHERE n IN ((total + 1) / 2, (total + 2) / 2)) AS median
			 FROM actions`,
			...base,
			start,
			end.valueOf()
		)
	]);
	const last = rows[SIZE - 1];
	return {
		month,
		stats,
		items: rows
			.slice(0, SIZE)
			.map(({ action, rule, created_at, ai_flagged, appeal_status, self_review }) => ({
				action,
				rule: rule && PUBLIC_RULES.has(rule) ? rule : null,
				created_at,
				ai_flagged,
				appeal_status,
				self_review
			})),
		cursor: rows.length > SIZE && last ? encodeCursor({ k: last.created_at, id: last.id }) : null
	};
}
