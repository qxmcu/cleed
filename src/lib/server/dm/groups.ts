// Group chats (docs/last-minute-add-ons.md, item 6). Groups reuse the direct-message tables:
// a dm_conversations row with kind 'group', members in dm_members with a role.
// - Age split: a group created by an under-18 is a teen group (only under-18s, teen chat rules
//   and safety checks); a group created by an adult holds only adults. Groups never mix ages.
// - Community groups: created by the community's owner or mods. Access 'community' lists the
//   group on the community page so any member can join; access 'invite' keeps it private.
// - Groups outside a community are always private (invite only).
// - Owners and mods add and remove members and rename the group; owners make or unmake mods.
// - Invited people find the group in Requests and join or decline; teens can only be added by
//   someone they follow back (the teen DM rule). Blocks stop adding either way.
// - New members see messages from when they joined.
import type { Db } from '../db.ts';
import type { SessionUser } from '../auth/session.ts';
import { ApiError, errors } from '../errors.ts';
import { ulid } from '../../shared/ulid.ts';
import { TEEN_SAFETY_NOTICE } from '../../shared/dm.ts';
import {
	GROUP_ADD_BATCH,
	GROUP_MAX_MEMBERS,
	GROUP_NAME_MAX,
	GROUPS_PER_DAY
} from '../../shared/groups.ts';
import { isMinor } from './rules.ts';
import { kick, publish } from './relay.ts';
import {
	appendStatements,
	bodyEnc,
	loadMembership,
	requireDmTerms,
	GROUP_NOTIFY_INLINE,
	notifyGroups,
	type ConversationRow,
	type MemberRow,
	type Wait
} from './service.ts';

type Group = ConversationRow & MemberRow;
const fail = (status: number, code: string, message: string) => new ApiError(status, code, message);

async function loadGroup(db: Db, me: SessionUser, id: string): Promise<Group> {
	const g = await loadMembership(db, me, id);
	if (g.kind !== 'group') throw errors.notFound();
	return g;
}

const canManage = (g: Group) => g.folder !== 'requests' && (g.role === 'owner' || g.role === 'mod');

function cleanName(raw: unknown) {
	const name = typeof raw === 'string' ? raw.trim().replace(/\s+/g, ' ') : '';
	if (!name) throw errors.badRequest('Give the group a name.', 'group_name_required');
	if ([...name].length > GROUP_NAME_MAX)
		throw errors.badRequest(`Group names are up to ${GROUP_NAME_MAX} characters.`, 'group_name');
	return name;
}

async function systemMessage(env: Env, g: { id: string }, text: string, now: number) {
	return appendStatements(env, g, {
		id: ulid(now),
		sender: null,
		kind: 'system',
		bodyEnc: await bodyEnc(env, text),
		now
	});
}

async function communityRole(db: Db, me: SessionUser, communityId: string) {
	return db.first<{ member: number; mod: number }>(
		`SELECT EXISTS (SELECT 1 FROM community_members WHERE community_id = ?1 AND user_id = ?2) AS member,
		        (EXISTS (SELECT 1 FROM community_mods WHERE community_id = ?1 AND user_id = ?2)
		         OR EXISTS (SELECT 1 FROM communities WHERE id = ?1 AND owner_id = ?2)) AS mod`,
		communityId,
		me.id
	);
}

/** Handles as typed ("@Asha", "asha"), cleaned and de-duplicated; invalid ones are dropped. */
function cleanHandles(raw: unknown): string[] {
	return [
		...new Set(
			(Array.isArray(raw) ? raw : [])
				.filter((h): h is string => typeof h === 'string')
				.map((h) => h.trim().replace(/^@/, '').toLowerCase())
				.filter((h) => /^[a-z0-9_-]{1,30}$/.test(h))
		)
	].slice(0, GROUP_ADD_BATCH);
}

export async function createGroup(
	env: Env,
	db: Db,
	me: SessionUser,
	raw: { name?: unknown; community?: unknown; access?: unknown; handles?: unknown },
	wait: Wait,
	now = Date.now()
) {
	await requireDmTerms(env, me);
	const name = cleanName(raw.name);
	let communityId: string | null = null;
	let access: 'community' | 'invite' = 'invite';
	if (typeof raw.community === 'string' && raw.community) {
		const c = await db.first<{ id: string; archived: number }>(
			'SELECT id, archived FROM communities WHERE slug = ?',
			raw.community
		);
		if (!c || c.archived) throw errors.notFound();
		const role = await communityRole(db, me, c.id);
		if (!role?.mod)
			throw errors.forbidden('Only the community’s owner and moderators can start its groups.');
		communityId = c.id;
		access = raw.access === 'community' ? 'community' : 'invite';
	}
	const today = await db.first<{ n: number }>(
		`SELECT COUNT(*) AS n FROM dm_conversations INDEXED BY dm_conversations_requester
		  WHERE requester_id = ? AND created_at >= ? AND kind = 'group'`,
		me.id,
		now - 86_400_000
	);
	if ((today?.n ?? 0) >= GROUPS_PER_DAY)
		throw fail(429, 'group_daily', `You can start up to ${GROUPS_PER_DAY} groups a day.`);
	// Check the people first, so a typo never leaves an empty group behind (7·M9).
	const typed = Array.isArray(raw.handles) ? raw.handles : [];
	if (typed.length && !cleanHandles(typed).length)
		throw errors.badRequest('Add people by their @handle.', 'group_handles');
	const id = ulid(now);
	const teen = isMinor(me) ? 'teen' : 'none';
	const statements = [
		env.DB.prepare(
			`INSERT INTO dm_conversations (id, pair_key, requester_id, state, teen, kind, name, community_id, group_access, member_count, created_at)
			 VALUES (?, ?, ?, 'active', ?, 'group', ?, ?, ?, 1, ?)`
		).bind(id, `group:${id}`, me.id, teen, name, communityId, access, now),
		env.DB.prepare(
			`INSERT INTO dm_members (conversation_id, user_id, folder, role, last_message_at) VALUES (?, ?, 'inbox', 'owner', ?)`
		).bind(id, me.id, now),
		...(await systemMessage(env, { id }, `${me.displayName} started the group.`, now))
	];
	if (teen === 'teen')
		statements.push(...(await systemMessage(env, { id }, TEEN_SAFETY_NOTICE, now + 1)));
	await env.DB.batch(statements);
	const handles = Array.isArray(raw.handles) ? raw.handles : [];
	const added = handles.length
		? await addMembers(env, db, me, id, { handles }, wait, now + 2)
		: { added: [], skipped: [] };
	return { id, ...added };
}

/** Owners and mods invite people by handle. Returns who was invited and who couldn't be. */
export async function addMembers(
	env: Env,
	db: Db,
	me: SessionUser,
	groupId: string,
	raw: { handles?: unknown },
	wait: Wait,
	now = Date.now()
) {
	const g = await loadGroup(db, me, groupId);
	if (!canManage(g))
		throw errors.forbidden('Only the group’s owner and moderators can add people.');
	const handles = cleanHandles(raw.handles);
	if (!handles.length) throw errors.badRequest('Add at least one person.', 'group_handles');
	const marks = handles.map(() => '?').join(',');
	const people = await db.all<{
		id: string;
		handle: string;
		status: string;
		age_band: string | null;
		in_group: number;
		blocked: number;
		follows_me: number;
		in_community: number;
	}>(
		`SELECT u.id, u.handle, u.status, u.age_band,
		        EXISTS (SELECT 1 FROM dm_members m WHERE m.conversation_id = ?1 AND m.user_id = u.id) AS in_group,
		        EXISTS (SELECT 1 FROM blocks b WHERE (b.user_id = u.id AND b.blocked_id = ?2) OR (b.user_id = ?2 AND b.blocked_id = u.id)) AS blocked,
		        EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = u.id AND f.followee_type = 'user' AND f.followee_id = ?2) AS follows_me,
		        (?3 IS NULL OR EXISTS (SELECT 1 FROM community_members cm WHERE cm.community_id = ?3 AND cm.user_id = u.id)) AS in_community
		   FROM users u WHERE u.handle IN (${marks})`,
		g.id,
		me.id,
		g.community_id,
		...handles
	);
	const teenGroup = g.teen !== 'none';
	const skipped: { handle: string; reason: string }[] = [];
	const ok: typeof people = [];
	for (const h of handles) {
		const p = people.find((x) => x.handle.toLowerCase() === h);
		const reason = !p
			? 'not_found'
			: p.in_group
				? 'already_in'
				: p.status !== 'active' || p.blocked
					? 'unavailable'
					: isMinor(p) !== teenGroup
						? 'age'
						: teenGroup && !p.follows_me
							? 'must_follow_you'
							: !p.in_community
								? 'not_in_community'
								: null;
		if (reason || !p) skipped.push({ handle: h, reason: reason ?? 'not_found' });
		else ok.push(p);
	}
	if (g.member_count + ok.length > GROUP_MAX_MEMBERS)
		throw fail(400, 'group_full', `Groups hold up to ${GROUP_MAX_MEMBERS} people.`);
	if (ok.length) {
		await env.DB.batch([
			...ok.map((p) =>
				// Invited people land in Requests with one unread, and see messages from now on.
				env.DB.prepare(
					`INSERT OR IGNORE INTO dm_members (conversation_id, user_id, folder, role, unread, cleared_seq, last_read_seq, last_message_at, notify_due)
					 VALUES (?, ?, 'requests', 'member', 1, ?, ?, ?, 1)`
				).bind(g.id, p.id, g.last_seq, g.last_seq, now)
			),
			// An invite from the owner or a mod lifts an earlier removal.
			...ok.map((p) =>
				env.DB.prepare('DELETE FROM dm_group_bans WHERE conversation_id = ? AND user_id = ?').bind(
					g.id,
					p.id
				)
			),
			env.DB.prepare(
				`UPDATE dm_conversations SET member_count = (SELECT COUNT(*) FROM dm_members WHERE conversation_id = ?1), version = version + 1 WHERE id = ?1`
			).bind(g.id)
		]);
		wait(publish(env, g.id, { t: 'changed', v: g.version + 1 }));
		// Invited people hear about it (7·M10): the first few now, the rest from the job.
		wait(notifyGroups(env, { budget: GROUP_NOTIFY_INLINE }).catch(() => 0));
	}
	return { added: ok.map((p) => p.handle), skipped };
}

/** Join a community-wide group from the community page. */
export async function joinGroup(
	env: Env,
	db: Db,
	me: SessionUser,
	groupId: string,
	wait: Wait,
	now = Date.now()
) {
	await requireDmTerms(env, me);
	const g = await db.first<ConversationRow>(
		"SELECT * FROM dm_conversations WHERE id = ? AND kind = 'group'",
		groupId
	);
	if (!g || g.group_access !== 'community' || !g.community_id || g.state === 'closed')
		throw errors.notFound();
	const role = await communityRole(db, me, g.community_id);
	if (!role?.member && !role?.mod)
		throw errors.forbidden('Join the community first to join its group chat.');
	// Someone a group's owner or mods removed needs a new invite to come back (7·M7).
	if (
		await db.first(
			'SELECT 1 FROM dm_group_bans WHERE conversation_id = ? AND user_id = ?',
			g.id,
			me.id
		)
	)
		throw errors.forbidden('The group’s moderators removed you. Ask them for an invite.');
	const banned = await db.first(
		'SELECT 1 FROM community_bans WHERE community_id = ? AND user_id = ? AND (expires_at IS NULL OR expires_at > ?)',
		g.community_id,
		me.id,
		now
	);
	if (banned) throw errors.forbidden('You are banned from that community.');
	if (isMinor(me) !== (g.teen !== 'none'))
		throw errors.forbidden(
			g.teen !== 'none'
				? 'This group is for members under 18.'
				: 'This group is for members 18 and over.'
		);
	const existing = await db.first<{ folder: string }>(
		'SELECT folder FROM dm_members WHERE conversation_id = ? AND user_id = ?',
		g.id,
		me.id
	);
	if (existing?.folder === 'requests') return answerInvite(env, db, me, g.id, true, wait, now);
	if (existing) return { ok: true, id: g.id };
	if (g.member_count >= GROUP_MAX_MEMBERS)
		throw fail(400, 'group_full', `This group is full (${GROUP_MAX_MEMBERS} people).`);
	await env.DB.batch([
		env.DB.prepare(
			`INSERT INTO dm_members (conversation_id, user_id, folder, role, cleared_seq, last_read_seq, last_message_at)
			 VALUES (?, ?, 'inbox', 'member', ?, ?, ?)`
		).bind(g.id, me.id, g.last_seq, g.last_seq, now),
		env.DB.prepare('UPDATE dm_conversations SET member_count = member_count + 1 WHERE id = ?').bind(
			g.id
		),
		...(await systemMessage(env, g, `${me.displayName} joined.`, now))
	]);
	wait(publish(env, g.id, { t: 'changed', v: g.version + 1 }));
	return { ok: true, id: g.id };
}

export async function answerInvite(
	env: Env,
	db: Db,
	me: SessionUser,
	groupId: string,
	accept: boolean,
	wait: Wait,
	now = Date.now()
) {
	const g = await loadGroup(db, me, groupId);
	if (g.folder !== 'requests') return { ok: true, id: g.id };
	if (!accept) {
		await env.DB.batch([
			env.DB.prepare('DELETE FROM dm_members WHERE conversation_id = ? AND user_id = ?').bind(
				g.id,
				me.id
			),
			env.DB.prepare(
				'UPDATE dm_conversations SET member_count = max(0, member_count - 1) WHERE id = ?'
			).bind(g.id)
		]);
		return { ok: true, id: g.id };
	}
	await requireDmTerms(env, me);
	await env.DB.batch([
		env.DB.prepare(
			`UPDATE dm_members SET folder = 'inbox', unread = 0 WHERE conversation_id = ? AND user_id = ?`
		).bind(g.id, me.id),
		...(await systemMessage(env, g, `${me.displayName} joined.`, now))
	]);
	wait(publish(env, g.id, { t: 'changed', v: g.version + 1 }));
	return { ok: true, id: g.id };
}

/** Leave a group. An owner who leaves hands the group to the longest-serving mod, then member. */
export async function leaveGroup(
	env: Env,
	db: Db,
	me: SessionUser,
	groupId: string,
	wait: Wait,
	now = Date.now()
) {
	const g = await loadGroup(db, me, groupId);
	const statements = [
		env.DB.prepare('DELETE FROM dm_members WHERE conversation_id = ? AND user_id = ?').bind(
			g.id,
			me.id
		),
		env.DB.prepare(
			'UPDATE dm_conversations SET member_count = max(0, member_count - 1) WHERE id = ?'
		).bind(g.id)
	];
	if (g.role === 'owner') {
		const next = await db.first<{ user_id: string }>(
			`SELECT user_id FROM dm_members WHERE conversation_id = ? AND user_id != ? AND folder != 'requests'
			  ORDER BY CASE role WHEN 'mod' THEN 0 ELSE 1 END, rowid LIMIT 1`,
			g.id,
			me.id
		);
		if (!next) {
			// The last member leaves: the group and its messages go.
			await env.DB.prepare('DELETE FROM dm_conversations WHERE id = ?').bind(g.id).run();
			return { ok: true };
		}
		statements.push(
			env.DB.prepare(
				"UPDATE dm_members SET role = 'owner' WHERE conversation_id = ? AND user_id = ?"
			).bind(g.id, next.user_id)
		);
	}
	if (g.folder !== 'requests')
		statements.push(...(await systemMessage(env, g, `${me.displayName} left.`, now)));
	await env.DB.batch(statements);
	wait(publish(env, g.id, { t: 'changed', v: g.version + 1 }));
	wait(kick(env, g.id, me.id));
	return { ok: true };
}

export async function removeMember(
	env: Env,
	db: Db,
	me: SessionUser,
	groupId: string,
	userId: string,
	wait: Wait,
	now = Date.now()
) {
	const g = await loadGroup(db, me, groupId);
	if (!canManage(g)) throw errors.forbidden();
	const target = await db.first<{ role: string; display_name: string; folder: string }>(
		`SELECT m.role, m.folder, u.display_name FROM dm_members m JOIN users u ON u.id = m.user_id
		  WHERE m.conversation_id = ? AND m.user_id = ?`,
		g.id,
		userId
	);
	if (!target || userId === me.id) throw errors.notFound();
	if (target.role === 'owner' || (target.role === 'mod' && g.role !== 'owner'))
		throw errors.forbidden('Only the owner can remove a moderator.');
	await env.DB.batch([
		env.DB.prepare('DELETE FROM dm_members WHERE conversation_id = ? AND user_id = ?').bind(
			g.id,
			userId
		),
		env.DB.prepare(
			'UPDATE dm_conversations SET member_count = max(0, member_count - 1) WHERE id = ?'
		).bind(g.id),
		env.DB.prepare(
			'INSERT OR IGNORE INTO dm_group_bans (conversation_id, user_id, created_at) VALUES (?, ?, ?)'
		).bind(g.id, userId, now),
		...(target.folder === 'requests'
			? []
			: await systemMessage(env, g, `${target.display_name} was removed.`, now))
	]);
	wait(publish(env, g.id, { t: 'changed', v: g.version + 1 }));
	// Their open chat stops getting live updates at once (7·L4).
	wait(kick(env, g.id, userId));
	return { ok: true };
}

export async function setMemberRole(
	env: Env,
	db: Db,
	me: SessionUser,
	groupId: string,
	userId: string,
	role: unknown
) {
	const g = await loadGroup(db, me, groupId);
	if (g.role !== 'owner') throw errors.forbidden('Only the owner can choose moderators.');
	if (role !== 'mod' && role !== 'member') throw errors.badRequest();
	const res = await env.DB.prepare(
		`UPDATE dm_members SET role = ? WHERE conversation_id = ? AND user_id = ? AND role != 'owner' AND folder != 'requests'`
	)
		.bind(role, g.id, userId)
		.run();
	if (!res.meta.changes) throw errors.notFound();
	return { ok: true };
}

export async function renameGroup(
	env: Env,
	db: Db,
	me: SessionUser,
	groupId: string,
	rawName: unknown,
	wait: Wait,
	now = Date.now()
) {
	const g = await loadGroup(db, me, groupId);
	if (!canManage(g)) throw errors.forbidden();
	const name = cleanName(rawName);
	await env.DB.batch([
		env.DB.prepare('UPDATE dm_conversations SET name = ? WHERE id = ?').bind(name, g.id),
		...(await systemMessage(env, g, `${me.displayName} renamed the group to “${name}”.`, now))
	]);
	wait(publish(env, g.id, { t: 'changed', v: g.version + 1 }));
	return { ok: true, name };
}

/** Members list (owner, mods, then members; invited people last), for the group's info panel. */
export async function groupMembers(db: Db, me: SessionUser, groupId: string) {
	const g = await loadGroup(db, me, groupId);
	const rows = await db.all<{
		user_id: string;
		role: 'owner' | 'mod' | 'member';
		folder: string;
		handle: string;
		display_name: string;
	}>(
		`SELECT m.user_id, m.role, m.folder, u.handle, u.display_name
		   FROM dm_members m INDEXED BY dm_members_conversation JOIN users u ON u.id = m.user_id
		  WHERE m.conversation_id = ? LIMIT ?`,
		g.id,
		GROUP_MAX_MEMBERS
	);
	const order = { owner: 0, mod: 1, member: 2 } as const;
	return {
		role: g.role,
		canManage: canManage(g),
		members: rows
			.map((r) => ({
				id: r.user_id,
				handle: r.handle,
				name: r.display_name,
				role: r.role,
				invited: r.folder === 'requests',
				me: r.user_id === me.id
			}))
			.sort(
				(a, b) =>
					Number(a.invited) - Number(b.invited) ||
					order[a.role] - order[b.role] ||
					a.name.localeCompare(b.name)
			)
	};
}

/** Community-wide groups shown on the community page, with a Join prompt for non-members. */
export async function communityGroups(db: Db, me: SessionUser | null, communityId: string) {
	if (!me) return [];
	const teen = isMinor(me) ? 'teen' : 'none';
	return (
		await db.all<{ id: string; name: string; member_count: number; joined: number }>(
			`SELECT c.id, c.name, c.member_count,
			        EXISTS (SELECT 1 FROM dm_members m WHERE m.conversation_id = c.id AND m.user_id = ? AND m.folder != 'requests') AS joined
			   FROM dm_conversations c INDEXED BY dm_groups_community
			  WHERE c.community_id = ? AND c.group_access = 'community' AND c.kind = 'group'
			    AND c.teen = ? AND c.state != 'closed'
			  ORDER BY c.member_count DESC LIMIT 10`,
			me.id,
			communityId,
			teen
		)
	).map((g) => ({ id: g.id, name: g.name, members: g.member_count, joined: !!g.joined }));
}

/**
 * Takes a member out of group chats: every group (account deletion) or one community's groups
 * (they left it, blocked it or were banned from it, 7·M7). With `ownerOnly` (a site ban) they
 * stay a member but hand over the groups they own (7·M8). An owner hands a group to the
 * longest-serving mod, else the longest-serving member; a group left empty is deleted.
 */
export async function departGroups(
	env: Env,
	userId: string,
	opts: { communityId?: string; ownerOnly?: boolean; teenOnly?: boolean } = {}
): Promise<number> {
	const groups = await env.DB.prepare(
		`SELECT m.conversation_id AS id, m.role FROM dm_members m JOIN dm_conversations c ON c.id = m.conversation_id
		  WHERE m.user_id = ? AND c.kind = 'group' ${opts.communityId ? 'AND c.community_id = ?' : ''}
		  ${opts.ownerOnly ? "AND m.role = 'owner'" : ''} ${opts.teenOnly ? "AND c.teen != 'none'" : ''} LIMIT 50`
	)
		.bind(userId, ...(opts.communityId ? [opts.communityId] : []))
		.all<{ id: string; role: string }>();
	if (!groups.results.length) return 0;
	const statements: D1PreparedStatement[] = [];
	for (const g of groups.results) {
		if (g.role === 'owner') {
			const next = await env.DB.prepare(
				`SELECT user_id FROM dm_members WHERE conversation_id = ? AND user_id != ? AND folder != 'requests'
				  ORDER BY CASE role WHEN 'mod' THEN 0 ELSE 1 END, rowid LIMIT 1`
			)
				.bind(g.id, userId)
				.first<{ user_id: string }>();
			if (!next) {
				if (!opts.ownerOnly)
					statements.push(env.DB.prepare('DELETE FROM dm_conversations WHERE id = ?').bind(g.id));
				continue;
			}
			statements.push(
				env.DB.prepare(
					"UPDATE dm_members SET role = 'owner' WHERE conversation_id = ? AND user_id = ?"
				).bind(g.id, next.user_id)
			);
			if (opts.ownerOnly)
				statements.push(
					env.DB.prepare(
						"UPDATE dm_members SET role = 'member' WHERE conversation_id = ? AND user_id = ?"
					).bind(g.id, userId)
				);
		}
		if (!opts.ownerOnly)
			statements.push(
				env.DB.prepare('DELETE FROM dm_members WHERE conversation_id = ? AND user_id = ?').bind(
					g.id,
					userId
				),
				env.DB.prepare(
					`UPDATE dm_conversations SET member_count = (SELECT COUNT(*) FROM dm_members WHERE conversation_id = ?1),
					 version = version + 1 WHERE id = ?1`
				).bind(g.id)
			);
	}
	if (statements.length) await env.DB.batch(statements);
	if (!opts.ownerOnly) for (const g of groups.results) await kick(env, g.id, userId);
	return groups.results.length;
}
