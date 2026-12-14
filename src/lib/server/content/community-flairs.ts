// Community flairs and joining terms (migrations/0020_community_flairs.sql). Post flairs are each
// community's own list (at least POST_FLAIRS_MIN); every new post in a community picks one. User
// flairs are labels members wear there; mods can make picking one part of joining. When a
// community has rules, joining records that the member ticked to accept them.
import { Db } from '../db.ts';
import { ApiError } from '../errors.ts';
import { ulid } from '../../shared/ulid.ts';
import {
	DEFAULT_POST_FLAIRS,
	FLAIR_COLORS,
	type CommunityFlair,
	type FlairColor,
	type FlairKind
} from '../../shared/communities.ts';

type FlairRow = { id: string; kind: FlairKind; name: string; color: string };

const shape = (r: FlairRow): CommunityFlair => ({
	id: r.id,
	name: r.name,
	color: (FLAIR_COLORS as readonly string[]).includes(r.color) ? (r.color as FlairColor) : 'neutral'
});

/** A flair stored as JSON by a query (json_object), or null. */
export function parseFlair(raw: string | null | undefined): CommunityFlair | null {
	if (!raw) return null;
	try {
		const f = JSON.parse(raw) as FlairRow;
		return f?.id ? shape(f) : null;
	} catch {
		return null;
	}
}

/** Both flair lists of a community, in the mods' order. */
export async function communityFlairs(db: Db, communityId: string) {
	const rows = await db.all<FlairRow>(
		`SELECT id, kind, name, color FROM community_flairs INDEXED BY community_flairs_list
		  WHERE community_id = ? ORDER BY kind, position, id LIMIT 60`,
		communityId
	);
	return {
		post: rows.filter((r) => r.kind === 'post').map(shape),
		user: rows.filter((r) => r.kind === 'user').map(shape)
	};
}

/** Flairs by id, for cards and comments (one indexed lookup per page). */
export async function flairsById(db: Db, ids: (string | null | undefined)[]) {
	const list = [...new Set(ids.filter((i): i is string => !!i))];
	if (!list.length) return new Map<string, CommunityFlair>();
	const rows = await db.all<FlairRow>(
		`SELECT id, kind, name, color FROM community_flairs WHERE id IN (${list.map(() => '?').join(',')})`,
		...list
	);
	return new Map(rows.map((r) => [r.id, shape(r)]));
}

/** The default post flairs a new community starts with. */
export function defaultFlairStatements(env: Env, communityId: string, now: number) {
	return DEFAULT_POST_FLAIRS.map((f, i) =>
		env.DB.prepare(
			`INSERT INTO community_flairs (id, community_id, kind, name, color, position, created_at)
			 VALUES (?, ?, 'post', ?, ?, ?, ?)`
		).bind(ulid(now + i), communityId, f.name, f.color, i + 1, now)
	);
}

/**
 * Joining, or finishing a join: a new member accepts the rules (when the community has any) and
 * picks a user flair (when the mods made one mandatory). Someone who joined before those terms
 * existed, or through onboarding, completes them the same way before posting. Throws 428 with
 * what's missing, so the join dialog can ask for it. Returns the statement to run, or null when
 * the member already meets the terms.
 */
export async function joinStatement(
	env: Env,
	db: Db,
	communityId: string,
	userId: string,
	input: Record<string, unknown>,
	now = Date.now()
) {
	const c = await db.first<{
		required: number;
		rules: number;
		member: number | null;
		accepted: number | null;
		flair: string | null;
	}>(
		`SELECT c.user_flair_required AS required,
		        (SELECT count(*) FROM community_rules WHERE community_id = c.id) AS rules,
		        m.user_id IS NOT NULL AS member, m.rules_accepted_at AS accepted, m.user_flair_id AS flair
		   FROM communities c LEFT JOIN community_members m ON m.community_id = c.id AND m.user_id = ?
		  WHERE c.id = ?`,
		userId,
		communityId
	);
	if (!c) throw new ApiError(404, 'not_found', 'That community doesn’t exist.');
	const needRules = c.rules > 0 && !c.accepted;
	const needFlair = c.required === 1 && !c.flair;
	if (c.member && !needRules && !needFlair) return null;
	const pick =
		typeof input.userFlairId === 'string' && input.userFlairId ? input.userFlairId : null;
	if (pick) {
		const ok = await db.first(
			`SELECT 1 FROM community_flairs WHERE id = ? AND community_id = ? AND kind = 'user'`,
			pick,
			communityId
		);
		if (!ok) throw new ApiError(400, 'user_flair', 'Pick one of this community’s user flairs.');
	}
	if (needRules && input.acceptRules !== true)
		throw new ApiError(428, 'rules_required', 'Tick the box to accept the community rules.');
	if (needFlair && !pick)
		throw new ApiError(428, 'user_flair_required', 'Pick a user flair to join this community.');
	if (c.member)
		return env.DB.prepare(
			`UPDATE community_members SET rules_accepted_at = coalesce(rules_accepted_at, ?),
			        user_flair_id = coalesce(?, user_flair_id)
			  WHERE community_id = ? AND user_id = ?`
		).bind(c.rules > 0 ? now : null, pick, communityId, userId);
	return memberInsert(
		env,
		communityId,
		userId,
		{
			userFlairId: pick,
			rulesAcceptedAt: c.rules > 0 ? now : null
		},
		now
	);
}

/** Checks a member's own flair pick (or clearing it) against the community's list. */
export async function checkUserFlair(db: Db, communityId: string, raw: unknown) {
	if (raw === null || raw === '') {
		const c = await db.first<{ required: number }>(
			'SELECT user_flair_required AS required FROM communities WHERE id = ?',
			communityId
		);
		if (c?.required)
			throw new ApiError(
				400,
				'user_flair_required',
				'This community asks every member for a flair.'
			);
		return null;
	}
	if (typeof raw !== 'string') throw new ApiError(400, 'user_flair', 'Pick a user flair.');
	const ok = await db.first(
		`SELECT 1 FROM community_flairs WHERE id = ? AND community_id = ? AND kind = 'user'`,
		raw,
		communityId
	);
	if (!ok) throw new ApiError(400, 'user_flair', 'Pick one of this community’s user flairs.');
	return raw;
}

/** Checks a post's community flair: required on new posts, and it must be this community's. */
export async function checkPostFlair(
	db: Db,
	communityId: string,
	flairId: string | null,
	required: boolean
) {
	if (!flairId) {
		if (required)
			throw new ApiError(400, 'community_flair_required', 'Pick a flair for this community.');
		return;
	}
	const ok = await db.first(
		`SELECT 1 FROM community_flairs WHERE id = ? AND community_id = ? AND kind = 'post'`,
		flairId,
		communityId
	);
	if (!ok) throw new ApiError(400, 'community_flair', 'Pick one of this community’s flairs.');
}

/** A new membership with what the member agreed to on joining (see joinStatement). */
export const memberInsert = (
	env: Env,
	communityId: string,
	userId: string,
	terms: { userFlairId: string | null; rulesAcceptedAt: number | null },
	now: number
) =>
	env.DB.prepare(
		`INSERT OR IGNORE INTO community_members (community_id, user_id, created_at, user_flair_id, rules_accepted_at)
		 VALUES (?, ?, ?, ?, ?)`
	).bind(communityId, userId, now, terms.userFlairId, terms.rulesAcceptedAt);
