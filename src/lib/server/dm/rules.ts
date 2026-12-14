// Who may message whom (the DM rules). Enforced on the server for every request and every send.
// - Blocks stop all contact, both ways.
// - Adults and under-18s can't message each other, except through an active Trusted colleague
//   (created only by the teen's invite and, for an adult, approved by the teen's parent).
// - Two under-18s can message each other only if they follow each other, or are Trusted colleagues.
// - Everyone else (two adults) starts with a request the receiver accepts or declines.
import type { Db } from '../db.ts';
import type { SessionUser } from '../auth/session.ts';
import { canWrite } from '../permissions.ts';
import type { DmTeen } from '../../shared/dm.ts';

export type Person = { id: string; status: string; age_band: string | null };
export const isMinor = (p: { age_band?: string | null; ageBand?: string | null }) =>
	(p.age_band ?? p.ageBand) === '14-17';

export type Eligibility =
	| { ok: true; mode: 'request' | 'direct'; teen: DmTeen; trustedId: string | null }
	| { ok: false; reason: 'self' | 'signed_out' | 'unavailable' | 'blocked' | 'teen_rules' };

export const pairKey = (a: string, b: string) => (a < b ? `${a}:${b}` : `${b}:${a}`);

export async function blockedEitherWay(db: Db, a: string, b: string): Promise<boolean> {
	return !!(await db.first(
		`SELECT 1 FROM blocks WHERE (user_id = ? AND blocked_id = ?) OR (user_id = ? AND blocked_id = ?) LIMIT 1`,
		a,
		b,
		b,
		a
	));
}

export async function activeTrusted(db: Db, a: Person, b: Person) {
	const teen = isMinor(a) ? a : isMinor(b) ? b : null;
	if (!teen) return null;
	const other = teen === a ? b : a;
	const row = await db.first<{ id: string }>(
		`SELECT id FROM trusted_colleagues
		  WHERE teen_id = ? AND other_id = ? AND status = 'active'`,
		teen.id,
		other.id
	);
	if (row) return row.id;
	// Two teens can each have invited the other.
	if (isMinor(other)) {
		const back = await db.first<{ id: string }>(
			`SELECT id FROM trusted_colleagues
			  WHERE teen_id = ? AND other_id = ? AND status = 'active'`,
			other.id,
			teen.id
		);
		if (back) return back.id;
	}
	return null;
}

export async function mutualFollow(db: Db, a: string, b: string): Promise<boolean> {
	const rows = await db.all<{ follower_id: string }>(
		`SELECT follower_id FROM follows INDEXED BY follows_unique
		  WHERE (follower_id = ? AND followee_type = 'user' AND followee_id = ?)
		     OR (follower_id = ? AND followee_type = 'user' AND followee_id = ?)`,
		a,
		b,
		b,
		a
	);
	return rows.length === 2;
}

/** Whether `me` may start (or keep) a conversation with `other`, and how. */
export async function eligibility(
	db: Db,
	me: SessionUser | null,
	other: Person | null
): Promise<Eligibility> {
	if (!me || !canWrite(me)) return { ok: false, reason: 'signed_out' };
	if (!other || other.status !== 'active') return { ok: false, reason: 'unavailable' };
	if (other.id === me.id) return { ok: false, reason: 'self' };
	if (await blockedEitherWay(db, me.id, other.id)) return { ok: false, reason: 'blocked' };
	const mine: Person = { id: me.id, status: me.status, age_band: me.ageBand };
	const minors = Number(isMinor(mine)) + Number(isMinor(other));
	if (minors === 0) return { ok: true, mode: 'request', teen: 'none', trustedId: null };
	const trustedId = await activeTrusted(db, mine, other);
	if (trustedId)
		return { ok: true, mode: 'direct', teen: minors === 2 ? 'teen' : 'mixed', trustedId };
	if (minors === 2 && (await mutualFollow(db, me.id, other.id)))
		return { ok: true, mode: 'request', teen: 'teen', trustedId: null };
	return { ok: false, reason: 'teen_rules' };
}

export const ELIGIBILITY_MESSAGE: Record<Exclude<Eligibility, { ok: true }>['reason'], string> = {
	self: "You can't message yourself.",
	signed_out: 'Sign in to send messages.',
	unavailable: 'This account can’t get messages.',
	blocked: "You can't message each other.",
	teen_rules: 'Messages between these accounts aren’t allowed.'
};
