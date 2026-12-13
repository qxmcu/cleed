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
	rulesRemindedAt: number | null;
	sessionId: string;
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
	defaultTab?: string;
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
		`SELECT s.id AS sid, s.last_seen, s.expires_at, u.id, u.handle, u.display_name, u.status, u.role,
		        u.is_builder, u.karma, u.age_band, u.prefs, u.created_at, u.post_count, u.onboarding_step,
		        u.cooloff_until, u.human_check, u.terms_version, u.privacy_version, s.reauth_at,
		        u.rules_reminded_at
		   FROM sessions s JOIN users u ON u.id = s.user_id
		  WHERE s.id = ? AND s.expires_at > ?`,
		sid,
		now
	);
	if (!row || row.status === 'banned') return null;
	if (now - row.last_seen > RENEW_AFTER_MS) {
		await db.run(
			'UPDATE sessions SET last_seen = ?, expires_at = ? WHERE id = ?',
			now,
			now + SESSION_TTL_MS,
			sid
		);
	}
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
		rulesRemindedAt: row.rules_reminded_at,
		sessionId: sid
	};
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
