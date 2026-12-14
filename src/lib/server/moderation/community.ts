import { ulid } from '../../shared/ulid.ts';
import { FLAIRS } from '../../shared/catalog.ts';
import {
	BANNER_COLORS,
	BANNER_MOTIFS,
	FLAIR_COLORS,
	FLAIR_KINDS,
	FLAIR_NAME_MAX,
	FLAIRS_MAX,
	POST_FLAIRS_MIN,
	parseBanner
} from '../../shared/communities.ts';
import { communityFlairs } from '../content/community-flairs.ts';
import type { SessionUser } from '../auth/session.ts';
import { Db } from '../db.ts';
import { errors } from '../errors.ts';
import { contentTarget } from './review.ts';
import { notify } from '../notify/notify.ts';
import { departGroups } from '../dm/groups.ts';

type Scope = {
	id: string;
	slug: string;
	name: string;
	owner: number;
	archived: number;
	allow_mature: number;
	description: string | null;
	visibility: string;
	banner: string | null;
	allowed_flairs: string | null;
};

export async function communityScope(db: Db, slug: string, me: SessionUser | null) {
	if (!me) throw errors.unauthorized();
	if (me.status !== 'active') throw errors.forbidden();
	const row = await db.first<Scope & { mod: string | null }>(
		`SELECT c.id, c.slug, c.name, c.archived, c.allow_mature, c.description, c.visibility, c.banner,
		  c.allowed_flairs, m.user_id AS mod,
		  (c.owner_id = ? OR m.is_owner = 1) AS owner
		  FROM communities c LEFT JOIN community_mods m ON m.community_id = c.id AND m.user_id = ?
		  WHERE c.slug = ?`,
		me.id,
		me.id,
		slug
	);
	if (!row) throw errors.notFound();
	if (!row.mod && !row.owner && me.role !== 'admin') throw errors.forbidden();
	return { ...row, owner: me.role === 'admin' ? 1 : row.owner, actor: me.id };
}

export async function communityQueue(db: Db, scope: Scope, after: string) {
	const posts = await db.all<{
		id: string;
		title: string | null;
		body: string;
		is_locked: number;
		community_pinned: number;
	}>(
		// Live posts only (held ones are for the author and admins), newest first (L9).
		`SELECT id, title, body, is_locked, community_pinned FROM posts
		 WHERE community_id = ? AND community_hidden = 0 AND status = 'live' AND id < ? ORDER BY id DESC LIMIT 25`,
		scope.id,
		after || '~'
	);
	const ids = posts.map(({ id }) => 'post:' + id);
	const [reports, flags] = await Promise.all([
		db.all<{
			id: string;
			target: string;
			reason: string;
			note: string | null;
			escalated_at: number | null;
		}>(
			`SELECT id, target, reason, note, escalated_at FROM reports WHERE community_id = ? AND status = 'open'
			 ORDER BY created_at, id LIMIT 25`,
			scope.id
		),
		ids.length
			? db.all<{ target: string; labels: string; reason: string | null }>(
					`SELECT target, labels, reason FROM ai_labels WHERE target IN (SELECT value FROM json_each(?))
			 AND needs_human = 1 AND overturned = 0 ORDER BY created_at, id LIMIT 25`,
					JSON.stringify(ids)
				)
			: []
	]);
	return { posts, reports, flags, next: posts.length === 25 ? (posts.at(-1)?.id ?? null) : null };
}

export async function communityTools(db: Db, scope: Scope) {
	const [rules, mods, bans, flairs, settings] = await Promise.all([
		db.all<{ id: string; title: string; text: string; position: number }>(
			'SELECT id, title, text, position FROM community_rules WHERE community_id = ? ORDER BY position LIMIT 10',
			scope.id
		),
		db.all<{ id: string; handle: string; is_owner: number }>(
			`SELECT u.id, u.handle, m.is_owner FROM community_mods m JOIN users u ON u.id = m.user_id
			 WHERE community_id = ? ORDER BY is_owner DESC, m.created_at LIMIT 6`,
			scope.id
		),
		db.all<{ user_id: string; handle: string; reason: string; expires_at: number | null }>(
			`SELECT b.user_id, u.handle, b.reason, b.expires_at FROM community_bans b JOIN users u ON u.id = b.user_id
			 WHERE community_id = ? ORDER BY b.created_at, b.user_id LIMIT 25`,
			scope.id
		),
		communityFlairs(db, scope.id),
		db.first<{ required: number }>(
			'SELECT user_flair_required AS required FROM communities WHERE id = ?',
			scope.id
		)
	]);
	return {
		rules,
		mods,
		bans,
		postFlairs: flairs.post,
		userFlairs: flairs.user,
		userFlairRequired: settings?.required === 1
	};
}

function text(raw: unknown, max: number) {
	if (typeof raw !== 'string' || !raw.trim() || raw.trim().length > max) throw errors.badRequest();
	return raw.trim();
}

export async function communityAction(
	env: Env,
	scoped: Scope & { actor: string },
	input: Record<string, unknown>,
	now = Date.now()
) {
	const { id, actor } = scoped;
	const reason = text(input.reason, 1000);
	const action = text(input.action, 40);
	const q = (sql: string, ...args: unknown[]) => env.DB.prepare(sql).bind(...args);
	const db = new Db(env.DB);
	const scope = `EXISTS (SELECT 1 FROM communities c JOIN users u ON u.id = ? WHERE c.id = ? AND u.status = 'active'
		AND (u.role = 'admin' OR c.owner_id = u.id OR EXISTS (
			SELECT 1 FROM community_mods m WHERE m.community_id = c.id AND m.user_id = u.id)))`;
	let target = 'community:' + id;
	let operation: D1PreparedStatement;
	const actorAdmin =
		(await db.first<{ role: string }>('SELECT role FROM users WHERE id = ?', actor))?.role ===
		'admin';
	const ops = {
		remove:
			'community_hidden = 1, also_main = CASE WHEN also_main = 1 THEN 1 ELSE 0 END, listed = CASE WHEN also_main = 1 THEN listed ELSE 0 END',
		pin: 'community_pinned = 1',
		unpin: 'community_pinned = 0',
		restore:
			'community_hidden = 0, listed = CASE WHEN also_main = 1 OR repost = 1 THEN listed ELSE 1 END',
		lock: 'is_locked = 1',
		unlock: 'is_locked = 0'
	} as const;
	// Extra statements that run after the action, only when it applied (report closing, M5).
	const after: D1PreparedStatement[] = [];
	let author: { id: string | null; kind: 'post' | 'comment'; postId: string } | null = null;

	if (Object.hasOwn(ops, action) || action === 'escalate' || action === 'dismiss') {
		target = text(input.target, 40);
		const content = contentTarget(target);
		if (!content) throw errors.badRequest();
		const postId =
			content.type === 'post'
				? content.id
				: await db
						.first<{ post_id: string }>('SELECT post_id FROM comments WHERE id = ?', content.id)
						.then((row) => row?.post_id);
		if (
			!postId ||
			!(await db.first('SELECT id FROM posts WHERE id = ? AND community_id = ?', postId, id))
		)
			throw errors.notFound();
		const contentAuthor = await db.first<{ author_id: string | null }>(
			`SELECT author_id FROM ${content.table} WHERE id = ?`,
			content.id
		);
		author = { id: contentAuthor?.author_id ?? null, kind: content.type, postId };
		if (action === 'dismiss') {
			// Reports the mods looked at and left: they close without touching the content.
			operation = q(
				`UPDATE reports SET status = 'dismissed' WHERE target = ? AND community_id = ? AND status = 'open'
				 AND escalated_at IS NULL AND ${scope}`,
				target,
				id,
				actor,
				id
			);
		} else if (action === 'escalate') {
			operation = q(
				`INSERT INTO reports (id, reporter_id, target, reason, note, community_id, escalated_at, created_at)
			 SELECT ?, ?, ?, 'community_escalation', ?, ?, ?, ? WHERE ${scope}`,
				ulid(now),
				actor,
				target,
				reason,
				id,
				now,
				now,
				actor,
				id
			);
		} else if (content.type === 'comment') {
			// Comments have no per-community copy, so a community removal is a removal; restoring
			// only undoes a removal by community mods, never one by a site admin.
			if (action !== 'remove' && action !== 'restore') throw errors.badRequest();
			if (action === 'restore' && !actorAdmin) {
				const last = await db.first<{ action: string }>(
					`SELECT action FROM moderation_actions WHERE target = ? AND action IN
					 ('remove', 'emergency_hide', 'ban_a', 'ban_b', 'community_remove', 'community_restore')
					 ORDER BY created_at DESC, id DESC LIMIT 1`,
					target
				);
				if (last?.action !== 'community_remove')
					throw errors.forbidden(
						'A site admin removed this comment, so only an admin can restore it.'
					);
			}
			operation = q(
				`UPDATE comments SET status = ?, moderation_version = moderation_version + 1
				 WHERE id = ? AND status = ? AND ${scope}`,
				action === 'remove' ? 'removed' : 'live',
				content.id,
				action === 'remove' ? 'live' : 'removed',
				actor,
				id
			);
		} else {
			// A site-wide lock by an admin outranks community mods until an admin lifts it.
			if (action === 'unlock' && !actorAdmin) {
				const lastLock = await db.first<{ action: string }>(
					`SELECT action FROM moderation_actions WHERE target = ? AND action IN ('lock', 'community_lock', 'community_unlock')
					 ORDER BY created_at DESC, id DESC LIMIT 1`,
					'post:' + postId
				);
				if (lastLock?.action === 'lock')
					throw errors.forbidden('An admin locked this thread, so only an admin can unlock it.');
			}
			operation = q(
				`UPDATE posts SET ${ops[action as keyof typeof ops]}, moderation_version = moderation_version + 1
				WHERE id = ? AND community_id = ? AND status != 'deleted'${action === 'restore' ? ' AND community_hidden = 1' : action === 'remove' ? ' AND community_hidden = 0' : ''} AND ${scope}`,
				postId,
				id,
				actor,
				id
			);
		}
	} else if (
		action === 'ban' ||
		action === 'unban' ||
		action === 'add_mod' ||
		action === 'remove_mod'
	) {
		if (action.endsWith('_mod') && !scoped.owner) throw errors.forbidden();
		const user = await db.first<{ id: string }>(
			'SELECT id FROM users WHERE handle = ?',
			text(input.handle, 40)
		);
		if (!user) throw errors.notFound();
		if (user.id === actor) throw errors.badRequest();
		target = 'user:' + user.id;
		if (action === 'ban' || action === 'unban') {
			// Nobody bans the owner or a site admin from a community, and only the owner or an
			// admin can ban another moderator.
			const standing = await db.first<{ role: string; owner: number; mod: string | null }>(
				`SELECT u.role, (c.owner_id = u.id OR coalesce(m.is_owner, 0) = 1) AS owner, m.user_id AS mod
				 FROM users u JOIN communities c ON c.id = ?
				 LEFT JOIN community_mods m ON m.community_id = c.id AND m.user_id = u.id
				 WHERE u.id = ?`,
				id,
				user.id
			);
			if (standing?.role === 'admin' || standing?.owner)
				throw errors.forbidden('The owner and site admins can’t be banned from a community.');
			if (standing?.mod && !scoped.owner)
				throw errors.forbidden('Only the owner can ban another moderator.');
		}
		switch (action) {
			case 'ban': {
				const days = input.days ? Number(input.days) : null;
				if (days !== null && (!Number.isInteger(days) || days < 1 || days > 365))
					throw errors.badRequest();
				operation = q(
					`INSERT INTO community_bans (community_id, user_id, reason, banned_by, expires_at)
					SELECT ?, ?, ?, ?, ? WHERE ${scope} ON CONFLICT(community_id, user_id) DO UPDATE SET
					reason = excluded.reason, banned_by = excluded.banned_by, expires_at = excluded.expires_at`,
					id,
					user.id,
					reason,
					actor,
					days === null ? null : now + days * 86_400_000,
					actor,
					id
				);
				break;
			}
			case 'unban':
				operation = q(
					`DELETE FROM community_bans WHERE community_id = ? AND user_id = ? AND ${scope}`,
					id,
					user.id,
					actor,
					id
				);
				break;
			case 'add_mod':
				operation = q(
					`INSERT OR IGNORE INTO community_mods (community_id, user_id)
					SELECT ?, ? WHERE ${scope} AND (SELECT count(*) FROM community_mods WHERE community_id = ? AND is_owner = 0) < 5`,
					id,
					user.id,
					actor,
					id,
					id
				);
				break;
			default:
				operation = q(
					`DELETE FROM community_mods WHERE community_id = ? AND user_id = ? AND is_owner = 0 AND ${scope}`,
					id,
					user.id,
					actor,
					id
				);
		}
	} else if (action === 'save_rule' || action === 'delete_rule') {
		const ruleId = typeof input.id === 'string' && input.id ? text(input.id, 26) : ulid(now);
		if (action === 'delete_rule') {
			operation = q(
				`DELETE FROM community_rules WHERE id = ? AND community_id = ? AND ${scope}`,
				ruleId,
				id,
				actor,
				id
			);
		} else {
			const position = Number(input.position);
			if (!Number.isInteger(position) || position < 1 || position > 10) throw errors.badRequest();
			operation = q(
				`INSERT INTO community_rules (id, community_id, title, text, position)
				SELECT ?, ?, ?, ?, ? WHERE ${scope} AND (
					EXISTS (SELECT 1 FROM community_rules WHERE id = ? AND community_id = ?) OR
					(SELECT count(*) FROM community_rules WHERE community_id = ?) < 10)
				ON CONFLICT (id) DO UPDATE SET title = excluded.title, text = excluded.text, position = excluded.position
				WHERE community_id = excluded.community_id`,
				ruleId,
				id,
				text(input.title, 100),
				text(input.text, 1000),
				position,
				actor,
				id,
				ruleId,
				id,
				id
			);
		}
	} else if (action === 'settings') {
		const flairs = Array.isArray(input.flairs) ? input.flairs : [];
		if (flairs.some((value) => !FLAIRS.some((flair) => flair.id === value)))
			throw errors.badRequest();
		// The banner keeps the {color, motif} shape the community header reads; a field that
		// wasn't sent keeps its saved value (M4).
		const saved = parseBanner(scoped.banner);
		const pick = <T extends string>(raw: unknown, allowed: readonly T[], fallback: T): T => {
			if (raw === undefined || raw === '') return fallback;
			if (!allowed.includes(raw as T)) throw errors.badRequest();
			return raw as T;
		};
		const banner = {
			color: pick(input.banner_color, BANNER_COLORS, saved.color),
			motif: pick(input.banner_motif, BANNER_MOTIFS, saved.motif as (typeof BANNER_MOTIFS)[number])
		};
		const description =
			typeof input.description === 'string' ? input.description.trim().slice(0, 1000) : '';
		// Archiving is the owner's call. An archive or removal by a site admin stays until an admin lifts it.
		const archived = input.archived ? 1 : 0;
		const adminArchive = `archived = 1 AND EXISTS (SELECT 1 FROM moderation_actions WHERE target = ?
			AND action IN ('archive', 'remove_community') AND created_at >= coalesce(archived_at, 0))`;
		const keep = !scoped.owner;
		operation = q(
			`UPDATE communities SET description = ?, banner = ?, allowed_flairs = ?, allow_mature = ?,
			archived = CASE WHEN ? OR (${adminArchive} AND ?) THEN archived ELSE ? END,
			archived_at = CASE WHEN ? OR (${adminArchive} AND ?) OR archived = ? THEN archived_at ELSE ? END
			WHERE id = ? AND ${scope}`,
			description,
			JSON.stringify(banner),
			JSON.stringify(flairs),
			input.mature ? 1 : 0,
			keep ? 1 : 0,
			'community:' + id,
			actorAdmin ? 0 : 1,
			archived,
			keep ? 1 : 0,
			'community:' + id,
			actorAdmin ? 0 : 1,
			archived,
			archived ? now : null,
			id,
			actor,
			id
		);
	} else if (action === 'save_flair' || action === 'delete_flair') {
		operation = await flairOperation(db, q, scope, { id, actor }, action, input, now);
		target = 'community:' + id;
	} else if (action === 'user_flair_required') {
		// Making a user flair mandatory needs at least one user flair to pick from.
		// The mod page's form sends a checkbox ('on'); the API sends a boolean.
		const on = input.required === true || input.required === 'on' ? 1 : 0;
		operation = q(
			`UPDATE communities SET user_flair_required = ? WHERE id = ? AND ${scope}
			   AND (? = 0 OR EXISTS (SELECT 1 FROM community_flairs WHERE community_id = ? AND kind = 'user'))`,
			on,
			id,
			actor,
			id,
			on,
			id
		);
		if (
			on &&
			!(await db.first(
				`SELECT 1 FROM community_flairs WHERE community_id = ? AND kind = 'user'`,
				id
			))
		)
			throw errors.badRequest('Add a user flair before making one mandatory.');
	} else {
		throw errors.badRequest();
	}

	if (author && (action === 'remove' || action === 'lock'))
		after.push(
			q(
				`UPDATE reports SET status = 'actioned' WHERE target = ? AND community_id = ? AND status = 'open'
				 AND escalated_at IS NULL`,
				target,
				id
			)
		);
	const [changed] = await env.DB.batch([
		operation,
		q(
			`INSERT INTO moderation_actions (id, actor_id, community_id, target, action, reason, created_at)
			SELECT ?, ?, ?, ?, ?, ?, ? WHERE changes() > 0`,
			ulid(now),
			actor,
			id,
			target,
			'community_' + action,
			reason,
			now
		)
	]);
	if (!changed?.meta.changes) throw errors.badRequest('The community action could not be applied.');
	if (after.length) await env.DB.batch(after);
	// A community ban also takes the member out of the community's group chats (7·M7).
	if (action === 'ban' && target.startsWith('user:'))
		await departGroups(env, target.slice(5), { communityId: id });
	// The member hears about community decisions on their content and on their membership (L14).
	const notice = COMMUNITY_NOTICE[action];
	const noticeUser = author?.id ?? (target.startsWith('user:') ? target.slice(5) : null);
	if (notice && noticeUser) {
		const what = author?.kind === 'comment' ? 'your comment' : 'your post';
		await notify(env, {
			userId: noticeUser,
			type: 'mod_action',
			target,
			text: `${notice.replace('{what}', what).replace('{community}', 'c/' + scoped.slug)} Moderator’s note: ${reason.slice(0, 300)}`,
			url: author ? '/p/' + author.postId : '/c/' + scoped.slug
		}).catch(() => undefined);
	}
	return { ok: true };
}

const COMMUNITY_NOTICE: Partial<Record<string, string>> = {
	remove: 'Moderators of {community} removed {what} from the community.',
	restore: 'Moderators of {community} restored {what}.',
	lock: 'Moderators of {community} locked comments on your post.',
	ban: 'Moderators of {community} banned you from the community.',
	unban: 'Moderators of {community} lifted your ban from the community.'
};

/**
 * Adds, renames or deletes a community flair. Post flairs never drop below POST_FLAIRS_MIN, and a
 * mandatory user flair keeps at least one to pick from. Each kind holds up to FLAIRS_MAX.
 */
async function flairOperation(
	db: Db,
	q: (sql: string, ...args: unknown[]) => D1PreparedStatement,
	scope: string,
	{ id, actor }: { id: string; actor: string },
	action: 'save_flair' | 'delete_flair',
	input: Record<string, unknown>,
	now: number
) {
	const flairId = typeof input.id === 'string' && input.id ? text(input.id, 40) : null;
	if (action === 'delete_flair') {
		if (!flairId) throw errors.badRequest();
		const row = await db.first<{ kind: string; left: number; required: number }>(
			`SELECT f.kind, (SELECT count(*) FROM community_flairs g WHERE g.community_id = f.community_id AND g.kind = f.kind) AS left,
			        c.user_flair_required AS required
			   FROM community_flairs f JOIN communities c ON c.id = f.community_id
			  WHERE f.id = ? AND f.community_id = ?`,
			flairId,
			id
		);
		if (!row) throw errors.notFound();
		if (row.kind === 'post' && row.left <= POST_FLAIRS_MIN)
			throw errors.badRequest(`A community keeps at least ${POST_FLAIRS_MIN} post flairs.`);
		if (row.kind === 'user' && row.required && row.left <= 1)
			throw errors.badRequest('Turn off the mandatory user flair before deleting the last one.');
		// The count is checked again inside the statement, so two deletes at once can't go below it.
		return q(
			`DELETE FROM community_flairs WHERE id = ? AND community_id = ? AND ${scope}
			   AND (SELECT count(*) FROM community_flairs g WHERE g.community_id = ? AND g.kind = ?) > ?`,
			flairId,
			id,
			actor,
			id,
			id,
			row.kind,
			row.kind === 'post' ? POST_FLAIRS_MIN : row.required ? 1 : 0
		);
	}
	const kind = input.kind;
	if (!(FLAIR_KINDS as readonly unknown[]).includes(kind)) throw errors.badRequest();
	const name = text(input.name, FLAIR_NAME_MAX).replace(/\s+/g, ' ');
	const color = (FLAIR_COLORS as readonly unknown[]).includes(input.color)
		? (input.color as string)
		: 'neutral';
	const position =
		input.position === undefined || input.position === '' ? 0 : Number(input.position);
	if (!Number.isInteger(position) || position < 0 || position > 100) throw errors.badRequest();
	if (flairId)
		return q(
			`UPDATE community_flairs SET name = ?, color = ?, position = ?
			  WHERE id = ? AND community_id = ? AND kind = ? AND ${scope}`,
			name,
			color,
			position,
			flairId,
			id,
			kind,
			actor,
			id
		);
	return q(
		`INSERT INTO community_flairs (id, community_id, kind, name, color, position, created_at)
		 SELECT ?, ?, ?, ?, ?, ?, ? WHERE ${scope}
		   AND (SELECT count(*) FROM community_flairs WHERE community_id = ? AND kind = ?) < ?`,
		ulid(now),
		id,
		kind,
		name,
		color,
		position,
		now,
		actor,
		id,
		id,
		kind,
		FLAIRS_MAX
	);
}
