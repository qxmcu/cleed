// Sessions: a random token in an HttpOnly __Host- cookie; D1 stores only its keyed hash.
// 30 days, renewed at most once a day so reading a page is not a write.
import { keyedHash, randomToken } from '../keys.ts';
import { clearCookie, deviceLabel, parseCookies, setCookie } from '../http.ts';
import type { Db } from '../db.ts';

export const SESSION_COOKIE = '__Host-cleed_session';
export const DEVICE_COOKIE = '__Host-cleed_device';
export const SESSION_TTL_MS = 30 * 24 * 3_600_000;
const RENEW_AFTER_MS = 24 * 3_600_000;
const DEVICE_TTL_S = 400 * 24 * 3600;

export type UserStatus =
	'onboarding' | 'awaiting_parent' | 'active' | 'cooloff' | 'banned' | 'deleting';

export type SessionUser = {
	id: string;
	handle: string;
	displayName: string;
	status: UserStatus;
	role: 'member' | 'admin';
	isBuilder: boolean;
	karma: number;
	ageBand: '14-17' | '18+' | null;
	prefs: UserPrefs;
	createdAt: number;
	postCount: number;
	/** Fail-open Turnstile result from the first post; null until then. */
	humanCheck: 'passed' | 'unverified' | null;
	onboardingStep: number;
	cooloffUntil: number | null;
	termsVersion: string | null;
	privacyVersion: string | null;
	/** When this session last re-confirmed a linked provider (checkpoint 16), or null. */
	reauthAt: number | null;
	/** When this session was created by an OAuth sign-in (0 for work done without a session). */
	signedInAt: number;
	rulesRemindedAt: number | null;
	/** The theme saved on the account, used on a device with no theme cookie yet. */
	theme?: 'dark' | 'paper' | 'system';
	/** Media key of the member's avatar picture, or null (initials). */
	avatarKey?: string | null;
	sessionId: string;
	/** True when this request moved the session's expiry forward; the cookie is re-sent then. */
	sessionRenewed?: boolean;
};

/** Whether GIFs wait for a tap: the member's choice, or on by default for under-18s. */
export function gifsOnTap(me: { ageBand: string | null; prefs: UserPrefs } | null): boolean {
	if (!me) return false;
	return me.prefs.gifsOnTap ?? me.ageBand !== '18+';
}

export type UserPrefs = {
	swearMask?: boolean;
	showMature?: boolean;
	personalise?: boolean;
	/** The Home feed tab that opens by default (one of FEED_TABS). */
	defaultTab?: string;
	/** Cut animations site-wide, whatever the device setting. */
	reduceMotion?: boolean;
	/** Who can @mention this member: everyone (default) or only people they follow. */
	mentions?: 'everyone' | 'following';
	/** Adults: false keeps the profile out of search engines and the sitemap (default on). */
	searchIndex?: boolean;
	notify?: Record<string, Record<string, boolean>>;
	quietHours?: { enabled: boolean; start: string; end: string };
	bundlePush?: boolean;
	/** GIFs stay still behind a "Show GIF" button until tapped. Unset: on for under-18s, off for adults. */
	gifsOnTap?: boolean;
	pushPrompted?: boolean;
	career?: { show?: boolean; hiddenSections?: string[] };
	profile?: { hiddenBlocks?: string[] };
	/** Direct messages: read receipts are on unless set to false. */
	dm?: { readReceipts?: boolean };
};

type Row = {
	sid: string;
	last_seen: number;
	expires_at: number;
	signed_in_at: number;
	id: string;
	handle: string;
	display_name: string;
	status: UserStatus;
	role: 'member' | 'admin';
	is_builder: number;
	karma: number;
	age_band: '14-17' | '18+' | null;
	prefs: string;
	created_at: number;
	post_count: number;
	human_check: 'passed' | 'unverified' | null;
	onboarding_step: number;
	cooloff_until: number | null;
	terms_version: string | null;
	privacy_version: string | null;
	reauth_at: number | null;
	rules_reminded_at: number | null;
	theme: 'dark' | 'paper' | 'system';
	avatar_key: string | null;
};

export function sessionTokenFrom(request: Request): string | undefined {
	return parseCookies(request.headers.get('cookie'))[SESSION_COOKIE];
}

function parsePrefs(json: string): UserPrefs {
	try {
		const p = JSON.parse(json) as unknown;
		return p && typeof p === 'object' ? (p as UserPrefs) : {};
	} catch {
		return {};
	}
}

/** Signed-in member for this token, or null. Banned members are signed out. */
export async function loadSession(
	env: Env,
	db: Db,
	token: string | undefined,
	now = Date.now()
): Promise<SessionUser | null> {
	if (!token || token.length > 100) return null;
	const sid = await keyedHash(env.DATA_KEY, 'session', token);
	const row = await db.first<Row>(
		`SELECT s.id AS sid, s.last_seen, s.expires_at, s.created_at AS signed_in_at, u.id, u.handle, u.display_name, u.status, u.role,
		        u.is_builder, u.karma, u.age_band, u.prefs, u.created_at, u.post_count, u.onboarding_step,
		        u.cooloff_until, u.human_check, u.terms_version, u.privacy_version, s.reauth_at,
		        u.rules_reminded_at, u.theme, u.avatar_key
		   FROM sessions s JOIN users u ON u.id = s.user_id
		  WHERE s.id = ? AND s.expires_at > ?`,
		sid,
		now
	);
	if (!row || row.status === 'banned') return null;
	// A mute or suspension that has run out ends here for the member themself; the cron sweep
	// (endExpiredCooloffs) does the same for everyone else within minutes.
	if (row.status === 'cooloff' && row.cooloff_until !== null && row.cooloff_until <= now) {
		await db.run(
			`UPDATE users SET status = 'active', cooloff_until = NULL
			  WHERE id = ? AND status = 'cooloff' AND cooloff_until <= ?`,
			row.id,
			now
		);
		row.status = 'active';
		row.cooloff_until = null;
	}
	const renew = now - row.last_seen > RENEW_AFTER_MS;
	if (renew) {
		await db.run(
			'UPDATE sessions SET last_seen = ?, expires_at = ? WHERE id = ?',
			now,
			now + SESSION_TTL_MS,
			sid
		);
	}
	return toSessionUser(row, sid, renew);
}

function toSessionUser(row: Row, sid: string, renew: boolean): SessionUser {
	return {
		id: row.id,
		handle: row.handle,
		displayName: row.display_name,
		status: row.status,
		role: row.role,
		isBuilder: row.is_builder === 1,
		karma: row.karma,
		ageBand: row.age_band,
		prefs: parsePrefs(row.prefs),
		createdAt: row.created_at,
		postCount: row.post_count,
		humanCheck: row.human_check,
		onboardingStep: row.onboarding_step,
		cooloffUntil: row.cooloff_until,
		termsVersion: row.terms_version,
		privacyVersion: row.privacy_version,
		reauthAt: row.reauth_at,
		signedInAt: row.signed_in_at,
		rulesRemindedAt: row.rules_reminded_at,
		theme: row.theme,
		avatarKey: row.avatar_key,
		sessionId: sid,
		sessionRenewed: renew
	};
}

/** A member as the server sees them, without a session (for work done on their behalf, such as
 * publishing a post a moderator approved). */
export async function userById(db: Db, id: string): Promise<SessionUser | null> {
	const row = await db.first<Row>(
		`SELECT '' AS sid, 0 AS last_seen, 0 AS expires_at, 0 AS signed_in_at, NULL AS reauth_at, u.id, u.handle, u.display_name, u.status,
		        u.role, u.is_builder, u.karma, u.age_band, u.prefs, u.created_at, u.post_count,
		        u.onboarding_step, u.cooloff_until, u.human_check, u.terms_version, u.privacy_version,
		        u.rules_reminded_at, u.theme, u.avatar_key
		   FROM users u WHERE u.id = ?`,
		id
	);
	return row ? toSessionUser(row, '', false) : null;
}

/** Ends every mute or suspension whose time has run out (cron: moderation-recheck). */
export async function endExpiredCooloffs(db: D1Database, now = Date.now()): Promise<number> {
	const res = await db
		.prepare(
			`UPDATE users SET status = 'active', cooloff_until = NULL
			  WHERE status = 'cooloff' AND cooloff_until <= ?`
		)
		.bind(now)
		.run();
	return res.meta.changes ?? 0;
}

export type NewSession = {
	token: string;
	statement: D1PreparedStatement;
	cookies: string[];
	deviceHash: string;
	deviceId: string;
};

/** Prepares a session row (to run alone or inside a batch) plus its cookies. */
export async function prepareSession(
	env: Env,
	userId: string,
	request: Request,
	now = Date.now()
): Promise<NewSession> {
	const token = randomToken(32);
	const sid = await keyedHash(env.DATA_KEY, 'session', token);
	const cookies = parseCookies(request.headers.get('cookie'));
	let deviceId = cookies[DEVICE_COOKIE];
	if (!deviceId || !/^[A-Za-z0-9_-]{20,64}$/.test(deviceId)) deviceId = randomToken(24);
	const deviceHash = await keyedHash(env.DATA_KEY, 'device', deviceId);
	const cf = (request as Request & { cf?: { city?: string } }).cf;
	const statement = env.DB.prepare(
		`INSERT INTO sessions (id, user_id, device, ip_city, last_seen, expires_at, device_hash)
		 VALUES (?, ?, ?, ?, ?, ?, ?)`
	).bind(
		sid,
		userId,
		deviceLabel(request.headers.get('user-agent')),
		cf?.city ?? null,
		now,
		now + SESSION_TTL_MS,
		deviceHash
	);
	return {
		token,
		statement,
		deviceHash,
		deviceId,
		cookies: [
			setCookie(SESSION_COOKIE, token, SESSION_TTL_MS / 1000),
			setCookie(DEVICE_COOKIE, deviceId, DEVICE_TTL_S)
		]
	};
}

export async function deleteSession(env: Env, token: string | undefined): Promise<void> {
	if (!token) return;
	const sid = await keyedHash(env.DATA_KEY, 'session', token);
	await env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(sid).run();
}

export async function deleteAllSessions(env: Env, userId: string): Promise<void> {
	await env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(userId).run();
}

/** The stored hash for a session token (to look up what happened to a deleted account). */
export async function sessionHash(env: Env, token: string | undefined): Promise<string | null> {
	if (!token || token.length > 100) return null;
	return keyedHash(env.DATA_KEY, 'session', token);
}

export const clearSessionCookie = () => clearCookie(SESSION_COOKIE);
