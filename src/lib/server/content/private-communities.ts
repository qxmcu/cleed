// Private communities (docs/last-minute-add-ons.md, item 4). A private community is invite-only:
// it isn't listed in the directory or search, its page and posts are for members only, and its
// posts never reach the main feeds. Moderators make invite links (7 days, up to 100 joins);
// the owner switches visibility.
import { ApiError, errors } from '../errors.ts';
import { Db } from '../db.ts';
import { communityFlairs, joinStatement } from './community-flairs.ts';
import type { SessionUser } from '../auth/session.ts';
import { requireWriter } from '../permissions.ts';
import { keyedHash, randomToken } from '../keys.ts';

export const INVITE_TTL_MS = 7 * 86_400_000;
export const INVITE_MAX_USES = 100;
/** Switching to private rewrites the community's posts, so it's capped. */
export const PRIVATE_SWITCH_MAX_POSTS = 2000;

/** Members, the community's mods and owner, and admins can see a private community. */
export async function canSeeCommunity(
	db: Db,
	me: SessionUser | null,
	communityId: string,
	visibility: string
): Promise<boolean> {
	if (visibility !== 'private') return true;
	if (!me) return false;
	if (me.role === 'admin') return true;
	// Mods always see it; a member who is banned from the community (and the ban hasn't run out)
	// no longer does.
	const row = await db.first(
		`SELECT 1 FROM community_mods WHERE community_id = ?1 AND user_id = ?2
		 UNION ALL
		 SELECT 1 FROM community_members m WHERE m.community_id = ?1 AND m.user_id = ?2
		    AND NOT EXISTS (SELECT 1 FROM community_bans b WHERE b.community_id = ?1 AND b.user_id = ?2
		                      AND (b.expires_at IS NULL OR b.expires_at > ?3))
		 LIMIT 1`,
		communityId,
		me.id,
		Date.now()
	);
	return !!row;
}

/** For a post in a community: false when the community is private and the viewer isn't in it. */
export async function canSeePostCommunity(
	db: Db,
	me: SessionUser | null,
	communityId: string | null
): Promise<boolean> {
	if (!communityId) return true;
	const c = await db.first<{ visibility: string }>(
		'SELECT visibility FROM communities WHERE id = ?',
		communityId
	);
	return !c || canSeeCommunity(db, me, communityId, c.visibility);
}

async function modScope(db: Db, me: SessionUser, slug: string) {
	const c = await db.first<{
		id: string;
		slug: string;
		name: string;
		visibility: string;
		archived: number;
		mod: number | null;
		owner: number | null;
	}>(
		`SELECT c.id, c.slug, c.name, c.visibility, c.archived,
		        (SELECT 1 FROM community_mods m WHERE m.community_id = c.id AND m.user_id = ?1) AS mod,
		        (c.owner_id = ?1 OR EXISTS (SELECT 1 FROM community_mods m WHERE m.community_id = c.id
		          AND m.user_id = ?1 AND m.is_owner = 1)) AS owner
		   FROM communities c WHERE c.slug = ?2`,
		me.id,
		slug
	);
	if (!c) throw errors.notFound();
	if (!c.mod && !c.owner && me.role !== 'admin') throw errors.forbidden();
	return c;
}

export async function createInvite(
	env: Env,
	db: Db,
	me: SessionUser | null,
	slug: string,
	now = Date.now()
) {
	const user = requireWriter(me);
	const c = await modScope(db, user, slug);
	if (c.archived) throw new ApiError(409, 'archived', 'This community is read-only.');
	const token = randomToken(24);
	await env.DB.prepare(
		`INSERT INTO community_invites (token_hash, community_id, created_by, created_at, expires_at, max_uses)
		 VALUES (?, ?, ?, ?, ?, ?)`
	)
		.bind(
			await keyedHash(env.DATA_KEY, 'invite', token),
			c.id,
			user.id,
			now,
			now + INVITE_TTL_MS,
			INVITE_MAX_USES
		)
		.run();
	return { url: `/c/invite/${token}`, expiresAt: now + INVITE_TTL_MS, maxUses: INVITE_MAX_USES };
}

export async function revokeInvites(env: Env, db: Db, me: SessionUser | null, slug: string) {
	const user = requireWriter(me);
	const c = await modScope(db, user, slug);
	await env.DB.prepare(
		'UPDATE community_invites SET revoked_at = ? WHERE community_id = ? AND revoked_at IS NULL'
	)
		.bind(Date.now(), c.id)
		.run();
	return { ok: true };
}

async function inviteRow(env: Env, token: string, now: number) {
	if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
	const row = await env.DB.prepare(
		`SELECT i.token_hash, i.community_id, i.expires_at, i.max_uses, i.uses, i.revoked_at,
		        c.slug, c.name, c.one_liner, c.member_count, c.archived, c.visibility
		   FROM community_invites i JOIN communities c ON c.id = i.community_id WHERE i.token_hash = ?`
	)
		.bind(await keyedHash(env.DATA_KEY, 'invite', token))
		.first<{
			token_hash: string;
			community_id: string;
			expires_at: number;
			max_uses: number;
			uses: number;
			revoked_at: number | null;
			slug: string;
			name: string;
			one_liner: string | null;
			member_count: number;
			archived: number;
			visibility: string;
		}>();
	if (!row) return null;
	const usable =
		!row.revoked_at && row.expires_at > now && row.uses < row.max_uses && !row.archived;
	return { ...row, usable };
}

export async function invitePreview(env: Env, token: string, now = Date.now()) {
	const row = await inviteRow(env, token, now);
	if (!row) return null;
	// What joining asks for: the rules to accept and the user flairs to pick from (usable links only).
	const db = new Db(env.DB);
	const [rules, flairs, settings] = row.usable
		? await Promise.all([
				db.all<{ id: string; title: string; text: string }>(
					'SELECT id, title, text FROM community_rules WHERE community_id = ? ORDER BY position LIMIT 10',
					row.community_id
				),
				communityFlairs(db, row.community_id),
				db.first<{ required: number }>(
					'SELECT user_flair_required AS required FROM communities WHERE id = ?',
					row.community_id
				)
			])
		: [[], { post: [], user: [] }, null];
	return {
		usable: row.usable,
		community: {
			slug: row.slug,
			name: row.name,
			oneLiner: row.one_liner ?? '',
			memberCount: row.member_count,
			private: row.visibility === 'private'
		},
		rules,
		userFlairs: flairs.user,
		userFlairRequired: settings?.required === 1
	};
}

export async function acceptInvite(
	env: Env,
	me: SessionUser | null,
	token: string,
	input: Record<string, unknown> = {},
	now = Date.now()
) {
	const user = requireWriter(me);
	const row = await inviteRow(env, token, now);
	if (!row) throw errors.notFound();
	if (!row.usable)
		throw new ApiError(
			410,
			'invite_expired',
			'This invite has expired. Ask a moderator for a new one.'
		);
	const banned = await env.DB.prepare(
		'SELECT 1 FROM community_bans WHERE community_id = ? AND user_id = ? AND (expires_at IS NULL OR expires_at > ?)'
	)
		.bind(row.community_id, user.id, now)
		.first();
	if (banned) throw errors.forbidden('You are banned from that community.');
	// The same terms as joining a public community: accept the rules, pick a required flair.
	const join = await joinStatement(env, new Db(env.DB), row.community_id, user.id, input, now);
	if (!join) return { slug: row.slug, url: `/c/${row.slug}` };
	const res = await env.DB.batch([
		join,
		env.DB.prepare(
			'UPDATE community_invites SET uses = uses + changes() WHERE token_hash = ? AND uses < max_uses'
		).bind(row.token_hash),
		env.DB.prepare(
			'UPDATE communities SET member_count = (SELECT count(*) FROM community_members WHERE community_id = ?1) WHERE id = ?1'
		).bind(row.community_id)
	]);
	void res;
	return { slug: row.slug, url: `/c/${row.slug}` };
}

export async function setVisibility(
	env: Env,
	db: Db,
	me: SessionUser | null,
	slug: string,
	visibility: unknown
) {
	const user = requireWriter(me);
	if (visibility !== 'public' && visibility !== 'private') throw errors.badRequest();
	const c = await modScope(db, user, slug);
	if (!c.owner && user.role !== 'admin')
		throw errors.forbidden('Only the owner can change who can see this community.');
	if (c.visibility === visibility) return { visibility };
	const statements = [
		env.DB.prepare('UPDATE communities SET visibility = ? WHERE id = ?').bind(visibility, c.id)
	];
	if (visibility === 'private') {
		const n = await db.first<{ n: number }>(
			'SELECT count(*) AS n FROM posts INDEXED BY posts_community_created WHERE community_id = ?',
			c.id
		);
		if ((n?.n ?? 0) > PRIVATE_SWITCH_MAX_POSTS)
			throw new ApiError(
				409,
				'too_many_posts',
				'Communities with more than 2,000 posts can’t switch to private.'
			);
		// Posts already shared to the main feeds leave them.
		statements.push(
			env.DB.prepare(
				'UPDATE posts SET also_main = 0 WHERE community_id = ? AND also_main = 1'
			).bind(c.id)
		);
	}
	await env.DB.batch(statements);
	return { visibility };
}
