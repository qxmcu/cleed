import { FLAIRS } from '../../shared/catalog.ts';
import { guardTarget } from './founder.ts';
import { closeTargetStatements } from './close.ts';
import { departGroups } from '../dm/groups.ts';
import { SELF_REVIEW_MIN } from '../../shared/policy.ts';
import { ulid } from '../../shared/ulid.ts';
import type { SessionUser } from '../auth/session.ts';
import { decrypt } from '../crypto.ts';
import { Db } from '../db.ts';
import { sendEmail } from '../email.ts';
import { ApiError, errors } from '../errors.ts';
import { keyedHash } from '../keys.ts';
import { notify } from '../notify/notify.ts';
import { DAY, nextStrike, SEVERE_RULES, STRIKE_WINDOW } from './policy.ts';
import { recordBanFlag } from './metrics.ts';
import { publishApproved } from '../content/posts.ts';
import { contentTarget, decisionTarget } from './review.ts';

const BAN_ACTIONS = ['ban_a', 'ban_b'];
const APPEALABLE = [
	'remove',
	'emergency_hide',
	'warn',
	'mute_24h',
	'suspend_7d',
	'ai_label',
	...BAN_ACTIONS
];
/** Decisions the member can open at /appeal/:id. A nudge is shown there but can't be appealed. */
const CASE_ACTIONS = [...APPEALABLE, 'nudge'];
const ACTIONS = [
	'approve',
	'hold',
	'fix_flair',
	'mark_mature',
	'nudge',
	'remove',
	'emergency_hide',
	'strike',
	'lock',
	'ban_a',
	'escalate'
];
const CASE_COLUMNS = `m.id, m.actor_id, m.action, m.rule, m.reason, m.target, m.created_at, m.appeal_status,
	c.user_id, c.evidence_summary, c.previous_content_status, c.previous_held_reason, c.confirm_by, c.confirmed_at, c.lifted_at`;

export const MEMBER_DECISIONS: Record<string, string> = {
	approve: 'Your post is live.',
	ai_label: 'An AI check labeled your content. You can ask a moderator to review it.',
	fix_flair: 'A moderator updated the flair on your post.',
	mark_mature: 'A moderator marked your post Mature.',
	nudge: 'A moderator sent you a note.',
	hold: 'Your post was moved to review. A human will check it within 24 h.',
	remove: 'A moderator removed your content. You can appeal this decision.',
	emergency_hide: 'A moderator removed your content. You can appeal this decision.',
	warn: 'A moderator issued a warning. You can appeal this decision.',
	mute_24h: 'Your account is read-only for 24 hours. You can appeal this decision.',
	suspend_7d: 'Your account is suspended for 7 days. You can read and appeal this decision.',
	ban_b:
		'Your account is banned after repeated strikes. You can sign in with a linked provider to appeal.',
	ban_a:
		'Your content was removed and your account was banned for a severe violation. The ban will lift if a moderator does not confirm it within 24 hours. You can sign in with a linked provider to appeal.',
	lock: 'A moderator locked comments on your post.'
};

type Decision = {
	id: string;
	actor_id: string;
	action: string;
	rule: string | null;
	reason: string;
	target: string;
	created_at: number;
	appeal_status: string | null;
	user_id: string;
	evidence_summary: string;
	previous_content_status: string | null;
	previous_held_reason: string | null;
	confirm_by: number | null;
	confirmed_at: number | null;
	lifted_at: number | null;
};

type ReportableContent = {
	author_id: string;
	role: string;
	created_at: number;
	status: string;
	held_reason: string | null;
	moderation_version: number;
	community_id: string | null;
};

function reasonText(value: unknown, max = 1000) {
	if (typeof value !== 'string' || !value.trim() || value.trim().length > max) {
		throw errors.badRequest('Enter a reason.', 'reason_required');
	}
	return value.trim();
}

export function requireAdmin(user: SessionUser | null) {
	if (!user) throw errors.unauthorized();
	if (user.role !== 'admin' || user.status !== 'active') throw errors.forbidden();
	return user;
}

function audit(
	env: Env,
	actor: string | null,
	target: string,
	action: string,
	rule: string | null,
	reason: string,
	now: number
) {
	return env.DB.prepare(
		`INSERT INTO moderation_actions (id, actor_id, target, action, rule, reason, created_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?)`
	).bind(ulid(now), actor, target, action, rule, reason, now);
}

async function activeStrikes(db: Db, user: string, now: number) {
	return db.all<{ created_at: number }>(
		'SELECT created_at FROM strikes WHERE user_id = ? AND expires_at > ? ORDER BY expires_at DESC LIMIT 4',
		user,
		now
	);
}

async function caseById(db: Db, decision: string) {
	return db.first<Decision>(
		`SELECT ${CASE_COLUMNS} FROM moderation_cases c JOIN moderation_actions m ON m.id = c.id WHERE c.id = ?`,
		decision
	);
}

async function decisionEmail(env: Env, user: string, decision: string, message: string) {
	const identity = await new Db(env.DB).first<{ email_enc: string }>(
		`SELECT email_enc FROM identities WHERE user_id = ? AND email_verified = 1 AND email_enc IS NOT NULL
		 ORDER BY linked_at LIMIT 1`,
		user
	);
	if (identity)
		await sendEmail(env, {
			to: await decrypt(identity.email_enc, env.DATA_KEY),
			userId: user,
			template: 'ban_or_suspension',
			subject: 'Cleed moderation decision',
			body: message + '\n\n' + env.PUBLIC_ORIGIN + '/appeal/' + decision
		});
}

const REPORTABLE = /^(post|comment|user|community|feedback|career):[0-9A-Za-z_-]{1,40}$/;

/** Content that still exists and isn't deleted; anything else only has reports left to close. */
async function decidable(env: Env, target: NonNullable<ReturnType<typeof decisionTarget>>) {
	const row = await env.DB.prepare(`SELECT status FROM ${target.table} WHERE id = ?`)
		.bind(target.id)
		.first<{ status: string }>();
	return !!row && row.status !== 'deleted';
}

export async function moderate(
	env: Env,
	actor: SessionUser,
	input: Record<string, unknown>,
	waitUntil: (job: Promise<unknown>) => void,
	now = Date.now()
) {
	requireAdmin(actor);
	const requested = typeof input.action === 'string' ? input.action : '';
	if (!ACTIONS.includes(requested) || typeof input.target !== 'string') throw errors.badRequest();
	const target = decisionTarget(input.target);
	// Reports on things with no decision of their own (a community, a feedback reply, a career
	// entry) and on content that was deleted can only be dismissed, which closes them (M1).
	if (!target || !(await decidable(env, target))) {
		if (requested !== 'approve' || !REPORTABLE.test(input.target)) throw errors.badRequest();
		const [reports, labels] = await env.DB.batch(closeTargetStatements(env.DB, input.target));
		if (!reports?.meta.changes && !labels?.meta.changes) throw errors.notFound();
		return { ok: true, closed: reports?.meta.changes ?? 0 };
	}
	const reason = reasonText(input.reason);
	const rule =
		typeof input.rule === 'string' && /^[a-z0-9_:-]{1,60}$/.test(input.rule) ? input.rule : null;
	const db = new Db(env.DB);
	const row = await db.first<ReportableContent>(
		target.type === 'post'
			? `SELECT p.author_id, u.role, p.created_at, p.status, p.held_reason, p.moderation_version, p.community_id
			   FROM posts p JOIN users u ON u.id = p.author_id WHERE p.id = ?`
			: target.type === 'comment'
				? `SELECT c.author_id, u.role, c.created_at, c.status, NULL AS held_reason, c.moderation_version, p.community_id
			   FROM comments c JOIN posts p ON p.id = c.post_id JOIN users u ON u.id = c.author_id WHERE c.id = ?`
				: `SELECT id AS author_id, role, created_at, status, NULL AS held_reason, moderation_version, NULL AS community_id
			   FROM users WHERE id = ?`,
		target.id
	);
	if (!row || row.status === 'deleted') throw errors.notFound();
	// Founder protection: other admins can't act on the founder or the founder's content, and
	// only the founder takes account actions (warnings, strikes, bans) against another admin.
	await guardTarget(
		db,
		actor,
		{ id: row.author_id, role: row.role },
		['warn', 'nudge', 'strike', ...BAN_ACTIONS, 'mute_24h', 'suspend_7d'].includes(requested)
	);
	const profile = target.type === 'user';
	// A profile has no content to hide, hold or relabel; those actions need a post or comment.
	if (
		profile &&
		['hold', 'remove', 'emergency_hide', 'fix_flair', 'mark_mature', 'lock'].includes(requested)
	)
		throw errors.badRequest('That action needs a post or comment.');
	if (requested === 'mark_mature') {
		// Mature hides a post from every under-18 account, the teen author's own included (M8).
		const author = await db.first<{ age_band: string | null }>(
			'SELECT age_band FROM users WHERE id = ?',
			row.author_id
		);
		if (author?.age_band !== '18+')
			throw errors.badRequest(
				'Posts by under-18 members can’t be marked Mature. Hold or remove it instead.',
				'teen_author'
			);
	}
	if (requested === 'hold' && row.status !== 'live')
		throw new ApiError(409, 'moderation_conflict', 'This item changed. Reload and try again.');
	const strike = requested === 'strike';
	const trackA = requested === 'ban_a';
	if (trackA && !SEVERE_RULES.some((value) => value === rule)) {
		throw errors.badRequest('Select a severe violation.');
	}
	if ((strike || trackA) && row.role === 'admin') throw errors.forbidden();
	const active = strike ? await activeStrikes(db, row.author_id, now) : [];
	const action = strike
		? nextStrike(
				active.map(({ created_at }) => created_at),
				now
			)
		: requested;
	const ban = BAN_ACTIONS.includes(action);
	const banEnd = trackA ? now + DAY : null;
	const holdEdit = target.type === 'post' ? ', held_reason = NULL' : '';
	const remove =
		(ban && !profile) ||
		requested === 'remove' ||
		requested === 'emergency_hide' ||
		(strike && input.remove === true && !profile);
	const evidence =
		CASE_ACTIONS.includes(action) &&
		typeof input.evidenceSummary === 'string' &&
		input.evidenceSummary.trim()
			? reasonText(input.evidenceSummary)
			: reason;
	if (['fix_flair', 'mark_mature', 'lock'].includes(action) && target.type !== 'post')
		throw errors.badRequest();
	if (action === 'fix_flair' && !FLAIRS.some(({ id }) => id === input.flair))
		throw errors.badRequest('Pick a flair.');

	const id = ulid(now);
	const linked = ban
		? await db.all<{ provider: string; provider_user_id: string }>(
				'SELECT provider, provider_user_id FROM identities WHERE user_id = ?',
				row.author_id
			)
		: [];
	const fingerprints = await Promise.all(
		linked.map(async ({ provider, provider_user_id }) => ({
			provider,
			hmac: await keyedHash(env.DATA_KEY, 'ban', provider + ':' + provider_user_id)
		}))
	);

	// Each statement is conditional on the audit insert. Its version check serializes human
	// actions with edits and AI. The strike count check also covers different content by one user.
	const hasDecision = 'EXISTS (SELECT 1 FROM moderation_actions WHERE id = ?)';
	const q = (sql: string, ...args: unknown[]) => env.DB.prepare(sql).bind(...args);
	const statements = [
		q(
			`INSERT INTO moderation_actions (id, actor_id, community_id, target, action, rule, reason, ai_flagged, created_at)
			SELECT ?, ?, ?, ?, ?, ?, ?, EXISTS (SELECT 1 FROM ai_labels WHERE target = ? AND needs_human = 1 AND overturned = 0), ?
			WHERE EXISTS (SELECT 1 FROM ${target.table} WHERE id = ? AND moderation_version = ? AND status = ?)
			AND (? = 0 OR (SELECT count(*) FROM strikes WHERE user_id = ? AND expires_at > ?) = ?)
			AND (? = 0 OR EXISTS (SELECT 1 FROM users WHERE id = ? AND status IN ('active', 'cooloff') AND role = 'member'))`,
			id,
			actor.id,
			row.community_id,
			input.target,
			action,
			rule,
			reason,
			input.target,
			now,
			target.id,
			row.moderation_version,
			row.status,
			strike ? 1 : 0,
			row.author_id,
			now,
			active.length,
			strike || ban ? 1 : 0,
			row.author_id
		)
	];
	let effect = '';
	const args: unknown[] = [];
	if (remove) effect = ", status = 'removed'" + holdEdit;
	if (action === 'approve' && ['held', 'removed'].includes(row.status))
		effect = ", status = 'live'" + holdEdit;
	if (action === 'hold') effect = ", status = 'held'";
	if (action === 'mark_mature') effect = ', is_mature = 1';
	if (action === 'lock') effect = ', is_locked = 1';
	if (action === 'fix_flair') {
		effect = ', flair = ?';
		args.push(input.flair);
	}
	statements.push(
		q(
			`UPDATE ${target.table} SET moderation_version = moderation_version + 1${effect}
		WHERE id = ? AND ${hasDecision}`,
			...args,
			target.id,
			id
		)
	);
	if (CASE_ACTIONS.includes(action)) {
		statements.push(
			q(
				`INSERT INTO moderation_cases (id, user_id, evidence_summary, previous_content_status, previous_held_reason, confirm_by)
			SELECT ?, ?, ?, ?, ?, ? WHERE ${hasDecision}`,
				id,
				row.author_id,
				evidence,
				remove ? row.status : null,
				row.held_reason,
				banEnd,
				id
			)
		);
	}
	if (row.held_reason === 'builder_queue' && action === 'approve' && target.type === 'post') {
		statements.push(
			q(
				`UPDATE users SET is_builder = 1, builder_method = coalesce(builder_method, 'manual')
			 WHERE id = ? AND ${hasDecision} AND EXISTS (SELECT 1 FROM builder_requests WHERE post_id = ? AND status = 'open')`,
				row.author_id,
				id,
				target.id
			),
			q(
				`UPDATE builder_requests SET status = 'approved' WHERE post_id = ? AND status = 'open' AND ${hasDecision}`,
				target.id,
				id
			)
		);
	}

	if (remove && target.type === 'post') {
		// A removed build no longer waits in the Builder queue.
		statements.push(
			q(
				`UPDATE builder_requests SET status = 'declined' WHERE post_id = ? AND status = 'open' AND ${hasDecision}`,
				target.id,
				id
			)
		);
	}
	if (action === 'approve' || remove) {
		statements.push(
			q(
				`UPDATE ai_labels SET needs_human = 0 WHERE target = ? AND ${hasDecision}`,
				input.target,
				id
			)
		);
		statements.push(
			q(`DELETE FROM moderation_backlog WHERE target = ? AND ${hasDecision}`, input.target, id)
		);
	}
	if (action !== 'escalate') {
		statements.push(
			q(
				`UPDATE reports SET status = ? WHERE target = ? AND status = 'open' AND ${hasDecision}`,
				action === 'approve' ? 'dismissed' : 'actioned',
				input.target,
				id
			)
		);
	} else {
		statements.push(
			q(
				`INSERT INTO grievances (id, type, target_url, description, received_at, deadline)
			SELECT ?, 'prohibited_content', ?, ?, ?, ? WHERE ${hasDecision}`,
				id,
				input.target,
				reason,
				now,
				now + 36 * 3_600_000,
				id
			)
		);
	}
	if (strike) {
		statements.push(
			q(
				`UPDATE strikes SET expires_at = ? WHERE user_id = ? AND expires_at > ? AND ${hasDecision}`,
				now + STRIKE_WINDOW,
				row.author_id,
				now,
				id
			)
		);
		statements.push(
			q(
				`INSERT INTO strikes (id, user_id, action_id, expires_at, created_at)
			SELECT ?, ?, ?, ?, ? WHERE ${hasDecision}`,
				id,
				row.author_id,
				id,
				now + STRIKE_WINDOW,
				now,
				id
			)
		);
	}
	if (action === 'mute_24h' || action === 'suspend_7d') {
		statements.push(
			q(
				// Only an active (or already cooling-off) account changes; a scheduled deletion stays
				// scheduled. A new mute never shortens a longer suspension that is running.
				`UPDATE users SET status = 'cooloff', cooloff_until = max(coalesce(cooloff_until, 0), ?)
				  WHERE id = ? AND status IN ('active', 'cooloff') AND ${hasDecision}`,
				now + DAY * (action === 'mute_24h' ? 1 : 7),
				row.author_id,
				id
			)
		);
	}
	if (ban) {
		statements.push(
			q(
				`UPDATE users SET status = 'banned', cooloff_until = NULL WHERE id = ? AND ${hasDecision}`,
				row.author_id,
				id
			)
		);
		statements.push(
			q(`DELETE FROM sessions WHERE user_id = ? AND ${hasDecision}`, row.author_id, id)
		);
		for (const { hmac, provider } of fingerprints) {
			statements.push(
				q(
					`INSERT OR IGNORE INTO ban_fingerprints (hmac, kind) SELECT ?, ? WHERE ${hasDecision}`,
					hmac,
					provider,
					id
				)
			);
			statements.push(
				q(
					`INSERT INTO moderation_case_fingerprints (case_id, hmac) SELECT ?, ? WHERE ${hasDecision}`,
					id,
					hmac,
					id
				)
			);
		}
	}
	const [written] = await env.DB.batch(statements);
	if (!written?.meta.changes)
		throw new ApiError(409, 'moderation_conflict', 'This item changed. Reload and try again.');
	if (ban) {
		waitUntil(recordBanFlag(env, row.author_id, id));
		// A banned owner can't run their group chats, so someone else takes them over (7·M8).
		waitUntil(departGroups(env, row.author_id, { ownerOnly: true }).catch(() => 0));
	}
	// A held post that a moderator approves goes live the same way a new post does.
	if (action === 'approve' && row.status === 'held' && target.type === 'post')
		waitUntil(publishApproved(env, target.id, waitUntil, now));
	// "Your post is live" only when it really was held or removed; dismissing reports on live
	// content tells the author nothing (M2). The member's message goes with holds, locks, Mature
	// and flair changes (L12).
	const wasHidden = row.status === 'held' || row.status === 'removed';
	if (MEMBER_DECISIONS[action] && (action !== 'approve' || (wasHidden && !profile)))
		waitUntil(
			notifyDecision(env, row.author_id, id, input.target, action, {
				comment: target.type === 'comment',
				message: ['hold', 'lock', 'mark_mature', 'fix_flair'].includes(action) ? reason : null
			})
		);
	return { id, action };
}

async function notifyDecision(
	env: Env,
	user: string,
	id: string,
	target: string,
	action: string,
	opts: { comment?: boolean; message?: string | null } = {}
) {
	let text = MEMBER_DECISIONS[action]!;
	if (opts.comment)
		text = text.replace('your post', 'your comment').replace('Your post', 'Your comment');
	if (opts.message) text = `${text} Moderator’s note: ${opts.message.slice(0, 300)}`;
	// Bell and push for every decision (bans included: the bell shows once the ban lifts and the
	// push reaches the member's devices); bans and suspensions also send an email (spec).
	await notify(env, {
		userId: user,
		type: 'mod_action',
		target,
		text,
		url: CASE_ACTIONS.includes(action)
			? '/appeal/' + id
			: target.startsWith('post:')
				? '/p/' + target.slice(5)
				: '/notifications'
	});
	if (BAN_ACTIONS.includes(action) || action === 'suspend_7d')
		await decisionEmail(env, user, id, text);
}

async function labelDecision(db: Db, user: string, id: string) {
	const label = await db.first<{
		target: string;
		reason: string | null;
		created_at: number;
		disposition: string;
	}>(
		`SELECT target, reason, created_at, disposition FROM ai_labels
		 WHERE id = ? AND overturned = 0 AND (needs_human = 1 OR labels != '[]')`,
		id
	);
	if (!label) return null;
	const target = contentTarget(label.target);
	if (!target) return null;
	const content = await db.first<{ status: string; version: number }>(
		`SELECT status, moderation_version AS version FROM ${target.table} WHERE id = ? AND author_id = ?
		  AND moderation_version = (SELECT content_version FROM ai_labels WHERE id = ?)`,
		target.id,
		user,
		id
	);
	if (!content) return null;
	const previous =
		(label.disposition === 'held' || label.disposition === 'removed') &&
		content.status === label.disposition
			? 'live'
			: null;
	return { ...label, previous, version: content.version };
}

export async function appealView(db: Db, userId: string, decision: string) {
	const row = await caseById(db, decision);
	if (!row) {
		const label = await labelDecision(db, userId, decision);
		if (!label) throw errors.notFound();
		return {
			id: decision,
			message: MEMBER_DECISIONS.ai_label,
			rule: null,
			reason: label.reason,
			evidence: null,
			status: null,
			createdAt: label.created_at,
			lifted: false,
			confirmed: false,
			appealable: true
		};
	}
	if (row.user_id !== userId || !CASE_ACTIONS.includes(row.action)) throw errors.notFound();
	const appeal = await db.first<{ status: string }>(
		'SELECT status FROM appeals WHERE action_id = ?',
		row.id
	);
	return {
		id: row.id,
		message: MEMBER_DECISIONS[row.action],
		rule: row.rule,
		reason: row.reason,
		evidence: row.evidence_summary,
		status: appeal?.status ?? null,
		createdAt: row.created_at,
		lifted: row.lifted_at !== null,
		confirmed: row.confirmed_at !== null,
		appealable: APPEALABLE.includes(row.action)
	};
}

export async function submitAppeal(
	env: Env,
	user: string,
	decision: string,
	input: Record<string, unknown>,
	now = Date.now()
) {
	const db = new Db(env.DB);
	if (!(await appealView(db, user, decision)).appealable)
		throw errors.badRequest('This note can’t be appealed.');
	const text = reasonText(input.text);
	let link: string | null = null;
	if (input.link) {
		try {
			const parsed = new URL(String(input.link));
			if (
				parsed.protocol !== 'https:' ||
				parsed.username ||
				parsed.password ||
				parsed.href.length > 1000
			)
				throw new Error();
			link = parsed.href;
		} catch {
			throw errors.badRequest('Enter an HTTPS link.');
		}
	}
	const id = ulid(now);
	const label = await labelDecision(db, user, decision);
	const statements: D1PreparedStatement[] = [];
	if (label) {
		const target = contentTarget(label.target)!;
		statements.push(
			env.DB.prepare(
				`INSERT OR IGNORE INTO moderation_actions (id, actor_id, target, action, reason, ai_flagged, created_at)
				SELECT ?, NULL, ?, 'ai_label', ?, 1, ? WHERE EXISTS (
					SELECT 1 FROM ${target.table} WHERE id = ? AND author_id = ? AND moderation_version = ?
				)`
			).bind(
				decision,
				label.target,
				label.reason ?? 'Needs human review.',
				label.created_at,
				target.id,
				user,
				label.version
			),
			env.DB.prepare(
				`INSERT OR IGNORE INTO moderation_cases (id, user_id, evidence_summary, previous_content_status)
				SELECT ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM moderation_actions WHERE id = ? AND actor_id IS NULL)`
			).bind(decision, user, label.reason ?? 'Needs human review.', label.previous, decision)
		);
	}
	statements.push(
		env.DB.prepare(
			`INSERT OR IGNORE INTO appeals (id, action_id, user_id, text, link, created_at)
			SELECT ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM moderation_cases WHERE id = ? AND user_id = ?)`
		).bind(id, decision, user, text, link, now, decision, user),
		env.DB.prepare(
			"UPDATE moderation_actions SET appeal_status = 'pending' WHERE id = ? AND EXISTS (SELECT 1 FROM appeals WHERE id = ?)"
		).bind(decision, id)
	);
	const written = (await env.DB.batch(statements)).at(-2);
	if (!written?.meta.changes)
		throw new ApiError(409, 'appeal_exists', 'An appeal has already been submitted.');
	return { id };
}

const caseIsLifted = 'EXISTS (SELECT 1 FROM moderation_cases WHERE id = ? AND lifted_at = ?)';

function unban(env: Env, decision: Decision, now: number) {
	const q = (sql: string, ...args: unknown[]) => env.DB.prepare(sql).bind(...args);
	return [
		q(
			`DELETE FROM ban_fingerprints WHERE hmac IN (SELECT hmac FROM moderation_case_fingerprints WHERE case_id = ?)
			AND ${caseIsLifted} AND NOT EXISTS (
				SELECT 1 FROM moderation_case_fingerprints f JOIN moderation_cases c ON c.id = f.case_id
				WHERE f.hmac = ban_fingerprints.hmac AND c.lifted_at IS NULL)`,
			decision.id,
			decision.id,
			now
		),
		q(
			`UPDATE users SET status = 'active' WHERE id = ? AND status = 'banned' AND ${caseIsLifted}
			AND NOT EXISTS (SELECT 1 FROM moderation_cases c JOIN moderation_actions m ON m.id = c.id
				WHERE c.user_id = users.id AND c.lifted_at IS NULL AND m.action IN ('ban_a','ban_b'))`,
			decision.user_id,
			decision.id,
			now
		)
	];
}

export async function expireTrackA(env: Env, now = Date.now(), userId?: string) {
	const db = new Db(env.DB);
	const due = await db.all<Decision>(
		`SELECT ${CASE_COLUMNS} FROM moderation_cases c JOIN moderation_actions m ON m.id = c.id
		 WHERE c.confirm_by <= ? AND c.confirmed_at IS NULL AND c.lifted_at IS NULL ${userId ? 'AND c.user_id = ?' : ''}
		 ORDER BY c.confirm_by, c.id LIMIT 10`,
		now,
		...(userId ? [userId] : [])
	);
	for (const decision of due) {
		const [lift] = await env.DB.batch([
			env.DB.prepare(
				'UPDATE moderation_cases SET lifted_at = ? WHERE id = ? AND confirmed_at IS NULL AND lifted_at IS NULL AND confirm_by <= ?'
			).bind(now, decision.id, now),
			...unban(env, decision, now)
		]);
		if (lift?.meta.changes) {
			await recordBanFlag(env, decision.user_id, null);
			// The member hears about an automatic lift too, like one by a moderator (6·L3).
			await notify(env, {
				userId: decision.user_id,
				type: 'mod_action',
				target: decision.target,
				text: 'Your ban has been lifted.',
				url: '/appeal/' + decision.id
			}).catch(() => undefined);
		}
	}
	return { checked: due.length };
}

export async function confirmTrackA(
	env: Env,
	actor: SessionUser,
	id: string,
	reason: unknown,
	now = Date.now()
) {
	requireAdmin(actor);
	const decision = await caseById(new Db(env.DB), id);
	if (!decision || decision.action !== 'ban_a') throw errors.notFound();
	const note = reasonText(reason);
	const auditId = ulid(now);
	const [written] = await env.DB.batch([
		env.DB.prepare(
			`INSERT INTO moderation_actions (id, actor_id, target, action, rule, reason, created_at)
			 SELECT ?, ?, ?, 'confirm_ban_a', ?, ?, ? WHERE EXISTS (
				SELECT 1 FROM moderation_cases WHERE id = ? AND confirm_by > ? AND confirmed_at IS NULL AND lifted_at IS NULL
			 )`
		).bind(auditId, actor.id, decision.target, decision.rule, note, now, id, now),
		env.DB.prepare(
			'UPDATE moderation_cases SET confirmed_at = ? WHERE id = ? AND EXISTS (SELECT 1 FROM moderation_actions WHERE id = ?)'
		).bind(now, id, auditId)
	]);
	if (!written?.meta.changes)
		throw new ApiError(409, 'confirmation_closed', 'The confirmation window has closed.');
	return { ok: true };
}

/** A moderator decides not to confirm a Track A ban: it lifts now instead of at the deadline. */
export async function liftTrackA(
	env: Env,
	actor: SessionUser,
	id: string,
	reason: unknown,
	waitUntil: (job: Promise<unknown>) => void,
	now = Date.now()
) {
	requireAdmin(actor);
	const decision = await caseById(new Db(env.DB), id);
	if (!decision || decision.action !== 'ban_a') throw errors.notFound();
	const note = reasonText(reason);
	const auditId = ulid(now);
	const [written] = await env.DB.batch([
		env.DB.prepare(
			`INSERT INTO moderation_actions (id, actor_id, target, action, rule, reason, created_at)
			 SELECT ?, ?, ?, 'lift_ban_a', ?, ?, ? WHERE EXISTS (
				SELECT 1 FROM moderation_cases WHERE id = ? AND confirmed_at IS NULL AND lifted_at IS NULL
			 )`
		).bind(auditId, actor.id, decision.target, decision.rule, note, now, id),
		env.DB.prepare(
			'UPDATE moderation_cases SET lifted_at = ? WHERE id = ? AND EXISTS (SELECT 1 FROM moderation_actions WHERE id = ?)'
		).bind(now, id, auditId),
		...unban(env, decision, now)
	]);
	if (!written?.meta.changes)
		throw new ApiError(409, 'confirmation_closed', 'This ban was already confirmed or lifted.');
	waitUntil(recordBanFlag(env, decision.user_id, null));
	waitUntil(
		notify(env, {
			userId: decision.user_id,
			type: 'mod_action',
			target: decision.target,
			text: 'Your ban has been lifted.',
			url: '/appeal/' + id
		})
	);
	return { ok: true };
}

export async function resolveAppeal(
	env: Env,
	actor: SessionUser,
	input: Record<string, unknown>,
	waitUntil: (job: Promise<unknown>) => void,
	now = Date.now()
) {
	requireAdmin(actor);
	if (
		typeof input.decision !== 'string' ||
		(input.outcome !== 'upheld' && input.outcome !== 'overturned')
	) {
		throw errors.badRequest();
	}
	const db = new Db(env.DB);
	const decision = await caseById(db, input.decision);
	if (!decision) throw errors.notFound();
	// Cleed has one admin for now, so a moderator may review an appeal of their own
	// decision, but only with a written justification that the modlog marks as such.
	const selfReview = decision.actor_id === actor.id;
	let reason = reasonText(input.reason);
	if (selfReview) {
		const justification = typeof input.justification === 'string' ? input.justification.trim() : '';
		if (justification.length < SELF_REVIEW_MIN || justification.length > 1000)
			throw errors.badRequest(
				`Write at least ${SELF_REVIEW_MIN} characters explaining why this decision holds up on review.`,
				'justification_required'
			);
		reason = justification;
	}
	const outcome = input.outcome;
	const logId = ulid(now);
	const q = (sql: string, ...args: unknown[]) => env.DB.prepare(sql).bind(...args);
	const logged = 'EXISTS (SELECT 1 FROM moderation_actions WHERE id = ?)';
	const statements = [
		q(
			`INSERT INTO moderation_actions (id, actor_id, target, action, rule, reason, ai_flagged, self_review, created_at)
			SELECT ?, ?, target, ?, rule, ?, ai_flagged, ?, ? FROM moderation_actions WHERE id = ?
			AND EXISTS (SELECT 1 FROM appeals WHERE action_id = ? AND status = 'open')`,
			logId,
			actor.id,
			'appeal_' + outcome,
			reason,
			selfReview ? 1 : 0,
			now,
			decision.id,
			decision.id
		),
		q(
			`UPDATE appeals SET status = ?, decided_by = ?, decided_at = ? WHERE action_id = ? AND ${logged}`,
			outcome,
			actor.id,
			now,
			decision.id,
			logId
		),
		q(
			`UPDATE moderation_actions SET appeal_status = ? WHERE id = ? AND ${logged}`,
			outcome,
			decision.id,
			logId
		)
	];
	if (outcome === 'upheld' && BAN_ACTIONS.includes(decision.action)) {
		// An upheld ban appeal is the human confirmation, so the 72-hour auto-lift must not undo it.
		statements.push(
			q(
				`UPDATE moderation_cases SET confirmed_at = coalesce(confirmed_at, ?) WHERE id = ? AND lifted_at IS NULL AND ${logged}`,
				now,
				decision.id,
				logId
			)
		);
	}
	if (outcome === 'overturned') {
		statements.push(q(`DELETE FROM strikes WHERE action_id = ? AND ${logged}`, decision.id, logId));
		statements.push(
			q(
				`UPDATE strikes SET expires_at = (SELECT max(created_at) + ? FROM strikes WHERE user_id = ? AND expires_at > ?)
			 WHERE user_id = ? AND expires_at > ? AND ${logged}`,
				STRIKE_WINDOW,
				decision.user_id,
				now,
				decision.user_id,
				now,
				logId
			)
		);
		if (decision.action === 'mute_24h' || decision.action === 'suspend_7d') {
			const end = decision.created_at + DAY * (decision.action === 'mute_24h' ? 1 : 7);
			statements.push(
				q(
					`UPDATE users SET status = 'active', cooloff_until = NULL
				WHERE id = ? AND status = 'cooloff' AND cooloff_until = ? AND ${logged}`,
					decision.user_id,
					end,
					logId
				)
			);
		}
		const target = contentTarget(decision.target);
		if (
			target &&
			decision.previous_content_status &&
			decision.previous_content_status !== 'removed'
		) {
			const held = target.type === 'post' ? ', held_reason = ?' : '';
			const args = target.type === 'post' ? [decision.previous_held_reason] : [];
			statements.push(
				q(
					`UPDATE ${target.table} SET status = ?, moderation_version = moderation_version + 1${held}
				WHERE id = ? AND status IN ('removed', 'held') AND ${logged} AND NOT EXISTS (
					SELECT 1 FROM moderation_actions m
					WHERE m.target = ? AND m.id > ? AND m.id < ? AND m.action IN ('remove','emergency_hide','ban_a','ban_b','warn','mute_24h','suspend_7d')
				)`,
					decision.previous_content_status,
					...args,
					target.id,
					logId,
					decision.target,
					decision.id,
					logId
				)
			);
			statements.push(
				q(
					`UPDATE ai_labels SET overturned = 1, needs_human = 0
				WHERE target = ? AND created_at <= ? AND ${logged}`,
					decision.target,
					decision.created_at,
					logId
				)
			);
		}
		if (decision.action === 'ai_label') {
			statements.push(
				q(
					`UPDATE ai_labels SET overturned = 1, needs_human = 0 WHERE id = ? AND ${logged}`,
					decision.id,
					logId
				)
			);
		}

		if (BAN_ACTIONS.includes(decision.action)) {
			statements.push(
				q(
					`UPDATE moderation_cases SET lifted_at = ? WHERE id = ? AND ${logged}`,
					now,
					decision.id,
					logId
				)
			);
			statements.push(...unban(env, decision, now));
		}
	}
	const [written] = await env.DB.batch(statements);
	if (!written?.meta.changes)
		throw new ApiError(409, 'appeal_closed', 'There is no open appeal for this decision.');
	const text =
		outcome === 'overturned'
			? 'Your appeal was approved.'
			: 'Your appeal was reviewed and the decision was upheld.';
	if (BAN_ACTIONS.includes(decision.action)) {
		if (outcome === 'overturned') waitUntil(recordBanFlag(env, decision.user_id, null));
		waitUntil(decisionEmail(env, decision.user_id, decision.id, text));
	}
	waitUntil(
		notify(env, {
			userId: decision.user_id,
			type: 'mod_action',
			target: decision.target,
			text,
			url: '/appeal/' + decision.id
		})
	);
	return { ok: true };
}

export { audit };
