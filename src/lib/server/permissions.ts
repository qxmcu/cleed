// The permissions matrix (build-spec › Permissions), checked on the server for every write.
// A member in cool-off, awaiting a parent, or still onboarding is treated as signed out for writes.
import { ApiError, errors } from './errors.ts';
import type { SessionUser } from './auth/session.ts';
import { policyOutdated } from '../shared/policy.ts';

export const DOWNVOTE_KARMA = 50;
export const LINK_BLOCK_MS = 24 * 3_600_000;
/** How long the stricter new-account limits last when the first-post human check couldn't run. */
export const UNVERIFIED_STRICT_MS = 7 * 24 * 3_600_000;

/** A new account whose first post had no valid Turnstile token (fail-open, see turnstile.ts). */
export function isUnverifiedNew(
	me: Pick<SessionUser, 'humanCheck' | 'createdAt'>,
	now = Date.now()
): boolean {
	return me.humanCheck === 'unverified' && now - me.createdAt < UNVERIFIED_STRICT_MS;
}

export type Actor = SessionUser & { isCommunityMod: boolean };

export function isAdmin(me: Pick<SessionUser, 'role'>): boolean {
	return me.role === 'admin';
}

/** Can this member write at all (post, comment, vote, follow, bookmark…)? */
export function canWrite(me: SessionUser | null, now = Date.now()): boolean {
	if (!me) return false;
	if (policyOutdated(me)) return false;
	if (me.status === 'cooloff') return !!me.cooloffUntil && me.cooloffUntil <= now;
	return me.status === 'active';
}

export function requireWriter(me: SessionUser | null, now = Date.now()): SessionUser {
	if (!me) throw errors.unauthorized();
	if (!canWrite(me, now)) {
		if (policyOutdated(me))
			throw new ApiError(
				403,
				'policy_update',
				'Accept the updated Terms and Privacy Notice to keep posting.'
			);
		if (me.status === 'awaiting_parent')
			throw errors.forbidden('Your parent or guardian needs to approve your account first.');
		if (me.status === 'deleting')
			throw errors.forbidden('Your account is scheduled for deletion. Cancel it to keep posting.');
		if (me.status === 'cooloff')
			throw errors.forbidden('You are in a cool-off period and can read but not post.');
		if (me.status === 'onboarding') throw errors.forbidden('Finish setting up your account first.');
		throw errors.forbidden();
	}
	return me;
}

const isTeen = (me: SessionUser) => me.ageBand === '14-17';

/** Links are blocked for the first 24 hours of an account (mods and admins excepted). */
export function canPostLinks(me: Actor, now = Date.now()): boolean {
	if (isAdmin(me) || me.isCommunityMod) return true;
	if (isTeen(me)) return false;
	if (isUnverifiedNew(me, now)) return false;
	return now - me.createdAt >= LINK_BLOCK_MS;
}

/** 'live': posts straight away; 'queue': a Member's one build waits for an admin; 'no': refused. */
export function buildPosting(me: Actor): 'live' | 'queue' | 'no' {
	if (isAdmin(me) || me.isCommunityMod || me.isBuilder) return 'live';
	if (isTeen(me)) return 'no';
	return 'queue';
}

export function canDownvote(me: Actor): boolean {
	return isAdmin(me) || me.isCommunityMod || me.karma >= DOWNVOTE_KARMA;
}

export function canSeeMature(me: SessionUser | null): boolean {
	if (me?.ageBand !== '18+') return false;
	return isAdmin(me) || me.prefs.showMature === true;
}

/** Swear masking is forced on for signed-out visitors and teens; adults choose. */
export function masksSwears(me: SessionUser | null): boolean {
	if (!me || isTeen(me)) return true;
	return me.prefs.swearMask !== false;
}

export function canTurnOffSwearMasking(me: SessionUser | null): boolean {
	return !!me && !isTeen(me);
}

export async function asActor(env: Env, me: SessionUser): Promise<Actor> {
	const mod = await env.DB.prepare('SELECT 1 FROM community_mods WHERE user_id = ? LIMIT 1')
		.bind(me.id)
		.first();
	return { ...me, isCommunityMod: !!mod };
}
