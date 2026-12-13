// Trusted colleagues: the only way an adult and an under-18 member can message each other, and a
// way for two teens who don't follow each other to talk.
// - Only the teen creates an invite: a single-use link that expires in 24 hours. Adults have no
//   way to send one.
// - The other person opens it while signed in and accepts.
// - Teen ↔ teen: active right away. Teen ↔ adult: the parent who gave consent approves it from an
//   emailed link first. The parent sees the teen's trusted colleagues (names only) and can remove any.
// - At most 10 per teen. The teen or the parent can remove one at any time, silently.
import type { Db } from '../db.ts';
import type { SessionUser } from '../auth/session.ts';
import { ApiError, errors } from '../errors.ts';
import { decrypt } from '../crypto.ts';
import { keyedHash, randomToken } from '../keys.ts';
import { sendEmail } from '../email.ts';
import { ulid } from '../../shared/ulid.ts';
import { consentStatement } from '../consent.ts';
import { notify } from '../notify/notify.ts';
import { canWrite } from '../permissions.ts';
import { TRUSTED_INVITE_TTL_MS, TRUSTED_MAX, TRUSTED_PARENT_TTL_MS } from '../../shared/dm.ts';
import { blockedEitherWay, isMinor, pairKey } from './rules.ts';
import { kick } from './relay.ts';

const hash = (env: Env, token: string) => keyedHash(env.DATA_KEY, 'trusted', token);
const LIST_LINK_TTL_MS = 30 * 86_400_000;

function requireTeen(me: SessionUser | null): SessionUser {
	if (!me || !canWrite(me)) throw errors.unauthorized();
	if (!isMinor(me))
		throw errors.forbidden('Only members under 18 can create Trusted colleague invites.');
	return me;
}

async function openCount(db: Db, teenId: string) {
	const row = await db.first<{ n: number }>(
		`SELECT count(*) AS n FROM trusted_colleagues INDEXED BY trusted_teen
		  WHERE teen_id = ? AND status IN ('pending_parent', 'active')`,
		teenId
	);
	return row?.n ?? 0;
}

export async function createInvite(env: Env, db: Db, me: SessionUser | null, now = Date.now()) {
	const teen = requireTeen(me);
	if ((await openCount(db, teen.id)) >= TRUSTED_MAX)
		throw new ApiError(
			409,
			'trusted_full',
			`You can have up to ${TRUSTED_MAX} Trusted colleagues. Remove one first.`
		);
	const token = randomToken(24);
	await db.run(
		'INSERT INTO trusted_invites (token_hash, teen_id, expires_at, created_at) VALUES (?, ?, ?, ?)',
		await hash(env, token),
		teen.id,
		now + TRUSTED_INVITE_TTL_MS,
		now
	);
	return { url: `${env.PUBLIC_ORIGIN}/trusted/${token}`, expiresAt: now + TRUSTED_INVITE_TTL_MS };
}

type InviteRow = {
	token_hash: string;
	teen_id: string;
	expires_at: number;
	used_at: number | null;
	handle: string;
	display_name: string;
	status: string;
	age_band: string | null;
};

async function inviteByToken(env: Env, db: Db, token: string) {
	if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
	return db.first<InviteRow>(
		`SELECT i.token_hash, i.teen_id, i.expires_at, i.used_at, u.handle, u.display_name, u.status, u.age_band
		   FROM trusted_invites i JOIN users u ON u.id = i.teen_id WHERE i.token_hash = ?`,
		await hash(env, token)
	);
}

/** What the invite page shows. Never says more than the teen's name. */
export async function invitePreview(
	env: Env,
	db: Db,
	me: SessionUser | null,
	token: string,
	now = Date.now()
) {
	const invite = await inviteByToken(env, db, token);
	if (!invite || invite.status !== 'active' || !isMinor(invite))
		return { state: 'invalid' as const };
	if (invite.used_at) return { state: 'used' as const };
	if (invite.expires_at < now) return { state: 'expired' as const };
	return {
		state: 'open' as const,
		teen: { name: invite.display_name, handle: invite.handle },
		own: me?.id === invite.teen_id,
		needsParent: !!me && !isMinor(me),
		expiresAt: invite.expires_at
	};
}

async function parentEmail(env: Env, db: Db, teenId: string) {
	const row = await db.first<{ parent_email_enc: string }>(
		`SELECT parent_email_enc FROM parent_consent_requests INDEXED BY parent_consent_teen
		  WHERE teen_user_id = ? AND outcome = 'approved' ORDER BY created_at DESC LIMIT 1`,
		teenId
	);
	return row ? decrypt(row.parent_email_enc, env.DATA_KEY) : null;
}

export async function acceptInvite(
	env: Env,
	db: Db,
	me: SessionUser | null,
	token: string,
	now = Date.now()
) {
	if (!me || !canWrite(me)) throw errors.unauthorized();
	const invite = await inviteByToken(env, db, token);
	if (!invite || invite.status !== 'active' || !isMinor(invite)) throw errors.notFound();
	if (invite.used_at) throw new ApiError(409, 'trusted_used', 'This invite has already been used.');
	if (invite.expires_at < now)
		throw new ApiError(410, 'trusted_expired', 'This invite has expired. Ask for a new one.');
	if (invite.teen_id === me.id)
		throw errors.badRequest("You can't accept your own invite.", 'self');
	if (await blockedEitherWay(db, me.id, invite.teen_id)) throw errors.notFound();
	if (
		await db.first(
			`SELECT 1 FROM trusted_colleagues WHERE teen_id = ? AND other_id = ? AND status IN ('pending_parent', 'active')`,
			invite.teen_id,
			me.id
		)
	)
		throw new ApiError(409, 'trusted_exists', 'You’re already Trusted colleagues.');
	if ((await openCount(db, invite.teen_id)) >= TRUSTED_MAX)
		throw new ApiError(
			409,
			'trusted_full',
			'This person already has the most Trusted colleagues allowed.'
		);

	const adult = !isMinor(me);
	let email: string | null = null;
	if (adult) {
		email = await parentEmail(env, db, invite.teen_id);
		if (!email)
			throw new ApiError(
				409,
				'trusted_no_parent',
				'Their parent or guardian can’t be reached yet, so this can’t go ahead.'
			);
	}
	const id = ulid(now);
	const parentToken = adult ? randomToken(24) : null;
	const used = await env.DB.batch([
		env.DB.prepare(
			'UPDATE trusted_invites SET used_at = ? WHERE token_hash = ? AND used_at IS NULL'
		).bind(now, invite.token_hash),
		env.DB.prepare(
			`INSERT INTO trusted_colleagues (id, teen_id, other_id, status, parent_token_hash, parent_expires_at, created_at, activated_at)
			 SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE changes() = 1`
		).bind(
			id,
			invite.teen_id,
			me.id,
			adult ? 'pending_parent' : 'active',
			parentToken ? await hash(env, parentToken) : null,
			adult ? now + TRUSTED_PARENT_TTL_MS : null,
			now,
			adult ? null : now
		)
	]);
	if (!used[0]?.meta.changes)
		throw new ApiError(409, 'trusted_used', 'This invite has already been used.');
	if (adult && email && parentToken) {
		const link = `${env.PUBLIC_ORIGIN}/trusted/parent/${parentToken}`;
		await sendEmail(env, {
			to: email,
			template: 'trusted_colleague_request',
			userId: invite.teen_id,
			subject: `@${invite.handle} wants to add a Trusted colleague on Cleed`,
			body: [
				`Your child (@${invite.handle} on Cleed) invited ${me.displayName} (@${me.handle}), an adult, to be a Trusted colleague. Trusted colleagues can send each other private messages.`,
				'',
				'Nothing can be sent until you approve. In their chat, photos are off, links show only as previews, every message is checked for safety, and both of them can report or block at any time.',
				'',
				'Approve or decline here (the link expires in 7 days). The same page lists all of your child’s Trusted colleagues (names only, never messages) and lets you remove any of them:',
				link,
				'',
				'If you do nothing, nothing changes and no messages can be sent. Read more: ' +
					`${env.PUBLIC_ORIGIN}/help/trusted-colleague`
			].join('\n')
		});
	} else {
		await notify(env, {
			userId: invite.teen_id,
			type: 'trusted',
			actorId: me.id,
			target: `user:${me.handle}`,
			text: `${me.displayName} is now your Trusted colleague`,
			url: '/settings/messages'
		});
	}
	return { status: adult ? 'pending_parent' : 'active', teen: invite.handle };
}

/** The teen's (or the other person's) list. */
export async function listTrusted(db: Db, me: SessionUser) {
	const rows = await db.all<{
		id: string;
		status: string;
		teen_id: string;
		other_id: string;
		handle: string;
		display_name: string;
		created_at: number;
	}>(
		isMinor(me)
			? `SELECT t.id, t.status, t.teen_id, t.other_id, u.handle, u.display_name, t.created_at
			     FROM trusted_colleagues t INDEXED BY trusted_teen JOIN users u ON u.id = t.other_id
			    WHERE t.teen_id = ? AND t.status IN ('pending_parent', 'active') ORDER BY t.created_at LIMIT 25`
			: `SELECT t.id, t.status, t.teen_id, t.other_id, u.handle, u.display_name, t.created_at
			     FROM trusted_colleagues t INDEXED BY trusted_other JOIN users u ON u.id = t.teen_id
			    WHERE t.other_id = ? AND t.status IN ('pending_parent', 'active') ORDER BY t.created_at LIMIT 25`,
		me.id
	);
	return rows.map((r) => ({
		id: r.id,
		status: r.status as 'pending_parent' | 'active',
		name: r.display_name,
		handle: r.handle,
		createdAt: r.created_at,
		canRemove: isMinor(me)
	}));
}

async function closeConversation(env: Env, db: Db, row: { teen_id: string; other_id: string }) {
	const c = await db.first<{ id: string }>(
		'SELECT id FROM dm_conversations WHERE pair_key = ? AND trusted_id IS NOT NULL',
		pairKey(row.teen_id, row.other_id)
	);
	if (!c) return;
	await env.DB.prepare(
		"UPDATE dm_conversations SET state = 'closed', trusted_id = NULL, version = version + 1 WHERE id = ?"
	)
		.bind(c.id)
		.run();
	await kick(env, c.id, null);
}

/** Removal by the teen: silent (the other person is not notified). */
export async function removeTrusted(
	env: Env,
	db: Db,
	me: SessionUser | null,
	id: string,
	now = Date.now()
) {
	const teen = requireTeen(me);
	const row = await db.first<{ teen_id: string; other_id: string }>(
		"SELECT teen_id, other_id FROM trusted_colleagues WHERE id = ? AND teen_id = ? AND status IN ('pending_parent', 'active')",
		id,
		teen.id
	);
	if (!row) throw errors.notFound();
	await db.run(
		"UPDATE trusted_colleagues SET status = 'removed', removed_at = ? WHERE id = ?",
		now,
		id
	);
	await closeConversation(env, db, row);
	return { ok: true };
}

// ───────────────────────────── The parent's page ─────────────────────────────

type ParentAccess = {
	teenId: string;
	teenHandle: string;
	teenName: string;
	pending: null | { id: string; name: string; handle: string; expired: boolean };
};

async function parentAccess(
	env: Env,
	db: Db,
	token: string,
	now: number
): Promise<ParentAccess | null> {
	if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
	const h = await hash(env, token);
	const request = await db.first<{
		id: string;
		teen_id: string;
		status: string;
		parent_expires_at: number;
		handle: string;
		display_name: string;
	}>(
		`SELECT t.id, t.teen_id, t.status, t.parent_expires_at, u.handle, u.display_name
		   FROM trusted_colleagues t JOIN users u ON u.id = t.other_id WHERE t.parent_token_hash = ?`,
		h
	);
	const teenId =
		request?.teen_id ??
		(
			await db.first<{ teen_id: string }>(
				'SELECT teen_id FROM trusted_parent_links WHERE token_hash = ? AND expires_at > ?',
				h,
				now
			)
		)?.teen_id;
	if (!teenId) return null;
	// The approval link also opens the list for 30 days after it was sent.
	if (
		request &&
		request.status !== 'pending_parent' &&
		request.parent_expires_at + LIST_LINK_TTL_MS < now
	)
		return null;
	const teen = await db.first<{ handle: string; display_name: string }>(
		'SELECT handle, display_name FROM users WHERE id = ?',
		teenId
	);
	if (!teen) return null;
	return {
		teenId,
		teenHandle: teen.handle,
		teenName: teen.display_name,
		pending:
			request && request.status === 'pending_parent'
				? {
						id: request.id,
						name: request.display_name,
						handle: request.handle,
						expired: request.parent_expires_at < now
					}
				: null
	};
}

export async function parentPage(env: Env, db: Db, token: string, now = Date.now()) {
	const access = await parentAccess(env, db, token, now);
	if (!access) return { state: 'invalid' as const };
	const list = await db.all<{
		id: string;
		status: string;
		display_name: string;
		handle: string;
		age_band: string | null;
		created_at: number;
	}>(
		`SELECT t.id, t.status, u.display_name, u.handle, u.age_band, t.created_at
		   FROM trusted_colleagues t INDEXED BY trusted_teen JOIN users u ON u.id = t.other_id
		  WHERE t.teen_id = ? AND t.status IN ('pending_parent', 'active') ORDER BY t.created_at LIMIT 25`,
		access.teenId
	);
	return {
		state: 'open' as const,
		teen: { name: access.teenName, handle: access.teenHandle },
		pending: access.pending,
		colleagues: list.map((r) => ({
			id: r.id,
			name: r.display_name,
			handle: r.handle,
			adult: !isMinor(r),
			status: r.status,
			since: r.created_at
		}))
	};
}

export async function parentDecide(
	env: Env,
	db: Db,
	request: Request,
	token: string,
	body: { decision?: unknown; guardian?: unknown },
	now = Date.now()
) {
	const access = await parentAccess(env, db, token, now);
	if (!access?.pending) throw errors.notFound();
	if (access.pending.expired)
		throw new ApiError(410, 'trusted_expired', 'This request has expired.');
	const approve = body.decision === 'approve';
	if (!approve && body.decision !== 'decline') throw errors.badRequest();
	if (approve && body.guardian !== true)
		throw errors.badRequest(
			`Confirm you are the parent or guardian of @${access.teenHandle}.`,
			'guardian_required'
		);
	const statements = [
		env.DB.prepare(
			`UPDATE trusted_colleagues SET status = ?, activated_at = ? WHERE id = ? AND status = 'pending_parent'`
		).bind(approve ? 'active' : 'declined', approve ? now : null, access.pending.id)
	];
	if (approve)
		statements.push(
			await consentStatement(
				env,
				request,
				access.teenId,
				'trusted_parent',
				'given',
				'parent_email',
				now
			)
		);
	await env.DB.batch(statements);
	if (approve) {
		const other = await db.first<{ other_id: string }>(
			'SELECT other_id FROM trusted_colleagues WHERE id = ?',
			access.pending.id
		);
		for (const userId of [access.teenId, other?.other_id].filter((x): x is string => !!x))
			await notify(env, {
				userId,
				type: 'trusted',
				target: `trusted:${access.pending.id}`,
				text: 'A Trusted colleague was approved',
				url: '/messages'
			});
	}
	return { ok: true, approved: approve };
}

export async function parentRemove(env: Env, db: Db, token: string, id: unknown, now = Date.now()) {
	const access = await parentAccess(env, db, token, now);
	if (!access || typeof id !== 'string') throw errors.notFound();
	const row = await db.first<{ teen_id: string; other_id: string }>(
		"SELECT teen_id, other_id FROM trusted_colleagues WHERE id = ? AND teen_id = ? AND status IN ('pending_parent', 'active')",
		id,
		access.teenId
	);
	if (!row) throw errors.notFound();
	await db.run(
		"UPDATE trusted_colleagues SET status = 'removed', removed_at = ? WHERE id = ?",
		now,
		id
	);
	await closeConversation(env, db, row);
	return { ok: true };
}

/** The teen asks Cleed to email their parent a fresh link to the list. At most one a day. */
export async function emailParentList(env: Env, db: Db, me: SessionUser | null, now = Date.now()) {
	const teen = requireTeen(me);
	const recent = await db.first(
		'SELECT 1 FROM trusted_parent_links INDEXED BY trusted_parent_links_teen WHERE teen_id = ? AND created_at > ?',
		teen.id,
		now - 86_400_000
	);
	if (recent)
		throw new ApiError(
			429,
			'trusted_list_recent',
			'A link was sent in the last day. Ask your parent to check their email.'
		);
	const email = await parentEmail(env, db, teen.id);
	if (!email)
		throw new ApiError(409, 'trusted_no_parent', 'There’s no parent email on your account yet.');
	const token = randomToken(24);
	await db.run(
		'INSERT INTO trusted_parent_links (token_hash, teen_id, expires_at, created_at) VALUES (?, ?, ?, ?)',
		await hash(env, token),
		teen.id,
		now + LIST_LINK_TTL_MS,
		now
	);
	await sendEmail(env, {
		to: email,
		template: 'trusted_colleague_list',
		userId: teen.id,
		subject: `@${teen.handle}'s Trusted colleagues on Cleed`,
		body: [
			`@${teen.handle} asked Cleed to send you the list of their Trusted colleagues. You'll see names only, never messages, and you can remove anyone on it.`,
			'',
			`${env.PUBLIC_ORIGIN}/trusted/parent/${token}`,
			'',
			'The link works for 30 days.'
		].join('\n')
	});
	return { ok: true };
}
