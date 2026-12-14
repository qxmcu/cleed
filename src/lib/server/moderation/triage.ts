// The moderation triage queue and decision context (admin queue and the ⋯ menu's Moderate sheet).
// One item per target: its reports grouped by reason, AI labels with reasons, held state, appeal
// or Track A confirmation, plus the member's strike history and a pre-filled suggestion.
import { dmReportSummary } from './dm.ts';
import { b64url } from '../keys.ts';
import { REPORT_REASONS } from '../../shared/reports.ts';
import type { SessionUser } from '../auth/session.ts';
import type { Db } from '../db.ts';
import { errors } from '../errors.ts';
import { nextStrike, SEVERE_RULES, STRIKE_WINDOW } from './policy.ts';
import { privateLabelRows, type PrivateLabel } from './queries.ts';
import { decisionTarget } from './review.ts';

export const TRIAGE_FILTERS = [
	'all',
	'reports',
	'ai',
	'held',
	'appeals',
	'confirmation',
	'legal'
] as const;
export type TriageFilter = (typeof TRIAGE_FILTERS)[number];
const PAGE = 25;

export type TriageRow = {
	key: string;
	kinds: string[];
	created_at: number;
	priority: number;
	deadline: number | null;
	reports: number;
	reasons: string[];
};

type SourceRow = {
	key: string;
	created_at: number;
	priority: number;
	deadline: number | null;
	reports: number;
	reasons: string | null;
};

const SOURCES: Record<Exclude<TriageFilter, 'all'>, string> = {
	reports: `SELECT target AS key, min(created_at) AS created_at, max(priority) AS priority, NULL AS deadline,
		count(*) AS reports, group_concat(reason) AS reasons
		FROM reports WHERE status = 'open' GROUP BY target`,
	// AI removals and severe safety categories come first (M12).
	ai: `SELECT target AS key, min(created_at) AS created_at,
		max(CASE WHEN disposition = 'removed' OR labels LIKE '%child_sexual%' OR labels LIKE '%malware%'
		              OR labels LIKE '%doxxing%' OR labels LIKE '%"violent_crimes"%' THEN 1 ELSE 0 END) AS priority,
		NULL AS deadline, 0 AS reports, NULL AS reasons
		FROM ai_labels WHERE needs_human = 1 AND overturned = 0 GROUP BY target`,
	held: `SELECT 'post:' || id AS key, created_at, 0 AS priority, NULL AS deadline, 0 AS reports, held_reason AS reasons
		FROM posts WHERE status = 'held'
		UNION ALL SELECT 'comment:' || id, created_at, 0, NULL, 0, NULL FROM comments WHERE status = 'held'`,
	appeals: `SELECT 'case:' || action_id AS key, created_at, 0 AS priority, created_at + 604800000 AS deadline,
		0 AS reports, NULL AS reasons FROM appeals WHERE status = 'open'`,
	confirmation: `SELECT 'case:' || id AS key, confirm_by - 86400000 AS created_at, 1 AS priority, confirm_by AS deadline,
		0 AS reports, NULL AS reasons FROM moderation_cases
		WHERE confirm_by IS NOT NULL AND confirmed_at IS NULL AND lifted_at IS NULL`,
	legal: `SELECT 'grievance:' || id AS key, received_at AS created_at, 1 AS priority, deadline, 0 AS reports, type AS reasons
		FROM grievances WHERE resolved_at IS NULL`
};

type Cursor = { p: number; t: number; k: string };
function readCursor(value: string | null): Cursor | null {
	if (!value || value.length > 200) return null;
	try {
		const data = JSON.parse(new TextDecoder().decode(b64url.decode(value))) as Cursor;
		return typeof data.p === 'number' && Number.isSafeInteger(data.t) && typeof data.k === 'string'
			? data
			: null;
	} catch {
		return null;
	}
}
const writeCursor = (c: Cursor) => b64url.encode(new TextEncoder().encode(JSON.stringify(c)));

/** Highest priority first, then oldest; one row per target across every source. */
const order = (a: TriageRow, b: TriageRow) =>
	b.priority - a.priority || a.created_at - b.created_at || (a.key < b.key ? -1 : 1);

export async function triageQueue(db: Db, filter: TriageFilter, cursorValue: string | null) {
	const cursor = readCursor(cursorValue);
	const names = (filter === 'all' ? Object.keys(SOURCES) : [filter]) as (keyof typeof SOURCES)[];
	const results = await db.batchAll<SourceRow>(
		names.map((name) => ({
			sql: `SELECT * FROM (${SOURCES[name]}) ${
				cursor
					? 'WHERE priority < ? OR (priority = ? AND (created_at > ? OR (created_at = ? AND key > ?)))'
					: ''
			} ORDER BY priority DESC, created_at, key LIMIT ?`,
			params: [...(cursor ? [cursor.p, cursor.p, cursor.t, cursor.t, cursor.k] : []), PAGE + 1]
		}))
	);
	const merged = new Map<string, TriageRow>();
	results.forEach((rows, i) => {
		const kind = names[i]!;
		for (const row of rows) {
			const found = merged.get(row.key);
			const reasons = kind === 'reports' && row.reasons ? row.reasons.split(',') : [];
			if (found) {
				found.kinds.push(kind);
				found.priority = Math.max(found.priority, row.priority);
				found.created_at = Math.min(found.created_at, row.created_at);
				found.reports += row.reports;
				found.reasons.push(...reasons);
				found.deadline = found.deadline ?? row.deadline;
			} else
				merged.set(row.key, {
					key: row.key,
					kinds: [kind],
					created_at: row.created_at,
					priority: row.priority,
					deadline: row.deadline,
					reports: row.reports,
					reasons
				});
		}
	});
	const sorted = [...merged.values()].sort(order);
	const items = sorted.slice(0, PAGE);
	const last = items.at(-1);
	const previews = await previewsFor(
		db,
		items.map((i) => i.key)
	);
	return {
		filter,
		items: items.map((item) => ({
			...item,
			reasons: summarise(item.reasons),
			preview: previews.get(item.key) ?? null
		})),
		cursor:
			sorted.length > PAGE && last
				? writeCursor({ p: last.priority, t: last.created_at, k: last.key })
				: null
	};
}

/** One line per item for the list: a post title, a comment's first words, or a handle. */
async function previewsFor(db: Db, keys: string[]) {
	const ids = (prefix: string) =>
		JSON.stringify(keys.filter((k) => k.startsWith(prefix)).map((k) => k.slice(prefix.length)));
	const cases = ids('case:');
	const [posts, comments, users, decisions] = await db.batchAll<{ key: string; text: string }>([
		{
			sql: `SELECT 'post:' || id AS key, coalesce(title, substr(body, 1, 120)) AS text FROM posts
				WHERE id IN (SELECT value FROM json_each(?))`,
			params: [ids('post:')]
		},
		{
			sql: `SELECT 'comment:' || id AS key, substr(body, 1, 120) AS text FROM comments
				WHERE id IN (SELECT value FROM json_each(?))`,
			params: [ids('comment:')]
		},
		{
			sql: `SELECT 'user:' || id AS key, '@' || handle AS text FROM users
				WHERE id IN (SELECT value FROM json_each(?))`,
			params: [ids('user:')]
		},
		{
			sql: `SELECT 'case:' || c.id AS key, '@' || coalesce(u.handle, '[deleted]') || ' · ' || m.action AS text
				FROM moderation_cases c JOIN moderation_actions m ON m.id = c.id LEFT JOIN users u ON u.id = c.user_id
				WHERE c.id IN (SELECT value FROM json_each(?))`,
			params: [cases]
		}
	]);
	const map = new Map(
		[...posts!, ...comments!, ...users!, ...decisions!].map((r) => [r.key, r.text])
	);
	// Direct messages: no content in the list, only that it is a private conversation.
	for (const k of keys) if (k.startsWith('dm:')) map.set(k, 'Direct messages (reported)');
	return map;
}

function summarise(reasons: string[]) {
	const counts = new Map<string, number>();
	for (const r of reasons) counts.set(r, (counts.get(r) ?? 0) + 1);
	return [...counts].sort((a, b) => b[1] - a[1]).map(([reason]) => reason);
}

const REASON_LABEL = new Map<string, string>(REPORT_REASONS.map((r) => [r.id, r.label]));
const SEVERE_LABEL: Record<string, string> = {
	csam: 'Child sexual abuse material',
	credible_threat: 'Credible threat of violence',
	doxxing: 'Doxxing',
	malware: 'Malware',
	non_consensual_intimate_images: 'Non-consensual intimate images',
	impersonation: 'Impersonation'
};
export function ruleLabel(rule: string | null) {
	if (!rule) return null;
	return SEVERE_LABEL[rule] ?? REASON_LABEL.get(rule.split(':')[0]!) ?? rule;
}

/** AI rubric labels mapped to the closest report rule. */
const LABEL_RULE: Record<string, string> = {
	spam: 'spam',
	self_promo: 'spam',
	personal_attack: 'attack',
	doxxing: 'doxxing',
	zero_effort: 'other'
};

export type ReportGroup = { reason: string; label: string; count: number; notes: string[] };
export type MemberSummary = {
	id: string;
	handle: string;
	display_name: string;
	status: string;
	role: string;
	age_band: string | null;
	karma: number;
	created_at: number;
	activeStrikes: number;
	nextStrike: string;
	strikes: { action_id: string; created_at: number; expires_at: number }[];
	decisions: {
		id: string;
		action: string;
		rule: string | null;
		created_at: number;
		appeal_status: string | null;
	}[];
};

export type Suggestion = {
	rule: string | null;
	track: 'A' | 'B' | null;
	action: 'approve' | 'remove' | 'ban_a' | 'mark_mature';
	message: string;
	evidence: string;
};

async function memberSummary(db: Db, id: string, now: number): Promise<MemberSummary | null> {
	const [user, strikes, decisions] = await Promise.all([
		db.first<Omit<MemberSummary, 'activeStrikes' | 'nextStrike' | 'strikes' | 'decisions'>>(
			'SELECT id, handle, display_name, status, role, age_band, karma, created_at FROM users WHERE id = ?',
			id
		),
		db.all<{ action_id: string; created_at: number; expires_at: number }>(
			'SELECT action_id, created_at, expires_at FROM strikes WHERE user_id = ? AND expires_at > ? ORDER BY expires_at DESC LIMIT 10',
			id,
			now - STRIKE_WINDOW
		),
		db.all<MemberSummary['decisions'][number]>(
			`SELECT m.id, m.action, m.rule, m.created_at, m.appeal_status FROM moderation_cases c
			 JOIN moderation_actions m ON m.id = c.id WHERE c.user_id = ? ORDER BY c.id DESC LIMIT 10`,
			id
		)
	]);
	if (!user) return null;
	const active = strikes.filter((s) => s.expires_at > now);
	return {
		...user,
		activeStrikes: active.length,
		nextStrike: nextStrike(
			active.map((s) => s.created_at),
			now
		),
		strikes,
		decisions
	};
}

async function reportGroups(db: Db, key: string): Promise<ReportGroup[]> {
	const rows = await db.all<{ reason: string; note: string | null }>(
		`SELECT reason, note FROM reports WHERE target = ? AND status = 'open' ORDER BY created_at DESC LIMIT 100`,
		key
	);
	const groups = new Map<string, ReportGroup>();
	for (const { reason, note } of rows) {
		const id = reason.split(':')[0]!;
		const group = groups.get(id) ?? {
			reason: id,
			label:
				REASON_LABEL.get(id) ??
				(id === 'community_escalation' ? 'Escalated by community mods' : id),
			count: 0,
			notes: []
		};
		group.count += 1;
		if (note && group.notes.length < 5) group.notes.push(note);
		groups.set(id, group);
	}
	return [...groups.values()].sort((a, b) => b.count - a.count);
}

export function suggest(
	reports: ReportGroup[],
	labels: PrivateLabel[],
	status: string | null,
	teenAuthor = false
): Suggestion {
	const top = reports[0];
	const label = labels.find((l) => l.labels.length);
	const aiRule = label?.labels.map((l) => LABEL_RULE[l]).find(Boolean) ?? null;
	const rule = top && top.reason !== 'community_escalation' ? top.reason : aiRule;
	const severe = !!rule && (SEVERE_RULES as readonly string[]).includes(rule);
	const evidence = [
		reports.length
			? `${reports.reduce((n, r) => n + r.count, 0)} open reports: ${reports
					.map((r) => `${r.label} ×${r.count}`)
					.join(', ')}.`
			: '',
		label
			? `AI: ${label.labels.join(', ') || 'needs human review'}${
					label.confidence !== null ? `, ${Math.round(label.confidence * 100)}% confident` : ''
				}.`
			: ''
	]
		.filter(Boolean)
		.join(' ');
	// Mature hides a post from under-18s, its own teen author included, so it's never suggested
	// for a teen's post (M8); hold or remove fit there instead.
	const onlyMature =
		!teenAuthor && !!label && label.labels.length === 1 && label.labels[0] === 'mature';
	return {
		rule,
		track: severe ? 'A' : rule ? 'B' : null,
		action: severe
			? 'ban_a'
			: onlyMature && !reports.length
				? 'mark_mature'
				: rule || status === 'held'
					? rule
						? 'remove'
						: 'approve'
					: 'approve',
		message: rule ? `Breaks the rule: ${ruleLabel(rule)}.` : 'Reviewed by a moderator.',
		evidence: evidence || 'Reviewed by a moderator.'
	};
}

type Content = {
	type: 'post' | 'comment' | 'user';
	id: string;
	title: string | null;
	body: string;
	status: string;
	author_id: string | null;
	community_id: string | null;
	community_slug: string | null;
	created_at: number;
	moderation_version: number;
	url: string;
	held_reason: string | null;
	is_locked: number;
};

async function loadContent(db: Db, key: string): Promise<Content | null> {
	const target = decisionTarget(key);
	if (!target) return null;
	if (target.type === 'post')
		return db.first<Content>(
			`SELECT 'post' AS type, p.id, p.title, p.body, p.status, p.author_id, p.community_id, c.slug AS community_slug,
			 p.created_at, p.moderation_version, '/p/' || p.id AS url, p.held_reason, p.is_locked
			 FROM posts p LEFT JOIN communities c ON c.id = p.community_id WHERE p.id = ?`,
			target.id
		);
	if (target.type === 'comment')
		return db.first<Content>(
			`SELECT 'comment' AS type, k.id, NULL AS title, k.body, k.status, k.author_id, p.community_id, c.slug AS community_slug,
			 k.created_at, k.moderation_version, '/p/' || p.id || '#c-' || k.id AS url, NULL AS held_reason, 0 AS is_locked
			 FROM comments k JOIN posts p ON p.id = k.post_id LEFT JOIN communities c ON c.id = p.community_id WHERE k.id = ?`,
			target.id
		);
	return db.first<Content>(
		`SELECT 'user' AS type, id, display_name AS title, coalesce(one_liner, '') || CASE WHEN bio IS NULL THEN '' ELSE char(10) || char(10) || bio END AS body,
		 status, id AS author_id, NULL AS community_id, NULL AS community_slug, created_at, moderation_version,
		 '/@' || handle AS url, NULL AS held_reason, 0 AS is_locked FROM users WHERE id = ?`,
		target.id
	);
}

type CaseRow = {
	id: string;
	action: string;
	rule: string | null;
	reason: string;
	target: string;
	actor_id: string | null;
	created_at: number;
	user_id: string | null;
	evidence_summary: string;
	confirm_by: number | null;
	confirmed_at: number | null;
	lifted_at: number | null;
	appeal_text: string | null;
	appeal_link: string | null;
	appeal_status: string | null;
};

/** Everything a moderator needs to decide on one item, on one screen. */
export async function triageItem(db: Db, viewer: SessionUser, key: string, now = Date.now()) {
	if (key.startsWith('dm:')) return dmReportSummary(db, key);
	if (key.startsWith('grievance:')) {
		const grievance = await db.first<Record<string, string | number | null>>(
			'SELECT id, type, target_url, description, received_at, ack_at, deadline FROM grievances WHERE id = ?',
			key.slice(10)
		);
		if (!grievance) throw errors.notFound();
		return { kind: 'legal' as const, key, grievance };
	}
	if (key.startsWith('case:')) {
		const decision = await db.first<CaseRow>(
			`SELECT m.id, m.action, m.rule, m.reason, m.target, m.actor_id, m.created_at, c.user_id, c.evidence_summary,
			 c.confirm_by, c.confirmed_at, c.lifted_at, a.text AS appeal_text, a.link AS appeal_link, a.status AS appeal_status
			 FROM moderation_cases c JOIN moderation_actions m ON m.id = c.id LEFT JOIN appeals a ON a.action_id = c.id
			 WHERE c.id = ?`,
			key.slice(5)
		);
		if (!decision) throw errors.notFound();
		const [content, member] = await Promise.all([
			loadContent(db, decision.target),
			decision.user_id ? memberSummary(db, decision.user_id, now) : null
		]);
		return {
			kind: 'case' as const,
			key,
			decision: {
				...decision,
				ruleLabel: ruleLabel(decision.rule),
				ownDecision: decision.actor_id === viewer.id,
				awaitingConfirmation:
					decision.confirm_by !== null &&
					decision.confirmed_at === null &&
					decision.lifted_at === null &&
					decision.confirm_by > now
			},
			content,
			member
		};
	}
	const content = await loadContent(db, key);
	if (!content || content.status === 'deleted') return closedTarget(db, key);
	const [labels, reports, member] = await Promise.all([
		content.type === 'user'
			? Promise.resolve([] as PrivateLabel[])
			: privateLabelRows(db, key, content.moderation_version),
		reportGroups(db, key),
		content.author_id ? memberSummary(db, content.author_id, now) : null
	]);
	return {
		kind: 'content' as const,
		key,
		content,
		labels,
		reports,
		member,
		suggestion: suggest(reports, labels, content.status, member?.age_band === '14-17')
	};
}

const ORPHAN_KIND: Record<string, string> = {
	post: 'A deleted post',
	comment: 'A deleted comment',
	user: 'A deleted account',
	community: 'A community',
	feedback: 'A feedback reply',
	career: 'A career entry'
};

/**
 * Reports on something with no decision of its own (a community, a feedback reply, a career
 * entry) or on content that was deleted: the panel shows the reports, a link to where the thing
 * lives, and one action, Dismiss, which closes them (M1).
 */
async function closedTarget(db: Db, key: string) {
	const [type, id = ''] = key.split(':') as [string, string?];
	if (!ORPHAN_KIND[type]) throw errors.notFound();
	const [reports, flagged, url] = await Promise.all([
		reportGroups(db, key),
		db.first('SELECT 1 FROM ai_labels WHERE target = ? AND needs_human = 1 LIMIT 1', key),
		orphanUrl(db, type, id)
	]);
	if (!reports.length && !flagged) throw errors.notFound();
	return { kind: 'closed' as const, key, what: ORPHAN_KIND[type]!, url, reports };
}

async function orphanUrl(db: Db, type: string, id: string): Promise<string | null> {
	if (type === 'community')
		return db
			.first<{ slug: string }>('SELECT slug FROM communities WHERE id = ?', id)
			.then((row) => (row ? '/c/' + row.slug : null));
	if (type === 'career')
		return db
			.first<{ handle: string }>(
				'SELECT u.handle FROM career_entries e JOIN users u ON u.id = e.user_id WHERE e.id = ?',
				id
			)
			.then((row) => (row ? '/@' + row.handle : null));
	if (type === 'feedback')
		return db
			.first<{ build_id: string }>('SELECT build_id FROM feedback WHERE id = ?', id)
			.then((row) => (row ? '/b/' + row.build_id + '/feedback' : null));
	return null;
}

export type TriageItem = Awaited<ReturnType<typeof triageItem>>;

/** What a community mod sees in the ⋯ menu's Moderate sheet for content in their community. */
export async function communityItem(db: Db, viewer: SessionUser, key: string) {
	const content = await loadContent(db, key);
	if (!content || content.type === 'user' || !content.community_id) throw errors.notFound();
	const mod = await db.first(
		'SELECT 1 FROM community_mods WHERE community_id = ? AND user_id = ?',
		content.community_id,
		viewer.id
	);
	if (!mod) throw errors.forbidden();
	const [labels, reports, state] = await Promise.all([
		privateLabelRows(db, key, content.moderation_version),
		reportGroups(db, key),
		db.first<{ hidden: number; escalated: number }>(
			`SELECT ${content.type === 'post' ? '(SELECT community_hidden FROM posts WHERE id = ?)' : "(SELECT status = 'removed' FROM comments WHERE id = ?)"} AS hidden,
			 EXISTS (SELECT 1 FROM reports WHERE target = ? AND status = 'open' AND escalated_at IS NOT NULL) AS escalated`,
			content.id,
			key
		)
	]);
	return {
		kind: 'community' as const,
		key,
		content,
		labels,
		reports,
		hidden: state?.hidden === 1,
		escalated: state?.escalated === 1
	};
}
