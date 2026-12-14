// The founder account (decided in chat, 14 Dec 2026): co-admins must never be able to take over
// the platform. Only the founder grants or revokes admin; no other admin can ban, suspend, mute,
// warn, strike or demote the founder, act on the founder's content, or take account actions
// against another admin. Database triggers (migration 0018) back the most serious of these up.
// If no founder is set (a database with no admin when the migration ran), every admin counts
// as the founder, so nobody is locked out.
import { ApiError } from '../errors.ts';
import type { Db } from '../db.ts';

const refuse = (message: string) => new ApiError(403, 'founder_protected', message);

export async function founderId(db: Db): Promise<string | null> {
	const row = await db.first<{ id: string }>(
		'SELECT id FROM users INDEXED BY users_one_founder WHERE is_founder = 1'
	);
	return row?.id ?? null;
}

/** Whether this admin has founder powers (true for every admin when no founder is set). */
export async function actsAsFounder(db: Db, actor: { id: string; role: string }) {
	if (actor.role !== 'admin') return false;
	const f = await founderId(db);
	return f === null || f === actor.id;
}

/** Granting or revoking admin: founder only. */
export async function requireFounder(db: Db, actor: { id: string; role: string }) {
	if (!(await actsAsFounder(db, actor))) throw refuse('Only the founder can add or remove admins.');
}

/**
 * Any moderation or account action aimed at a member (or their content). `accountAction` is true
 * for strikes, warnings, mutes, suspensions, bans and admin user changes.
 */
export async function guardTarget(
	db: Db,
	actor: { id: string; role: string },
	target: { id: string; role: string },
	accountAction: boolean
) {
	const f = await founderId(db);
	if (f && target.id === f && actor.id !== f)
		throw refuse('The founder’s account and posts can only be changed by the founder.');
	if (accountAction && target.role === 'admin' && target.id !== actor.id && f && actor.id !== f)
		throw refuse('Only the founder can take account actions against another admin.');
}
