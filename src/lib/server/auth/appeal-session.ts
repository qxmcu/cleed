import { Db } from '../db.ts';
import { clearCookie, parseCookies, redirect, setCookie } from '../http.ts';
import { keyedHash, randomToken } from '../keys.ts';
import { APPEAL_TTL } from '../moderation/policy.ts';
import { SESSION_COOKIE } from './session.ts';

export const APPEAL_COOKIE = '__Host-cleed_appeal';

export type AppealSession = { caseId: string; userId: string };

export async function loadAppealSession(env: Env, db: Db, request: Request, now = Date.now()) {
	const token = parseCookies(request.headers.get('cookie'))[APPEAL_COOKIE];
	if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
	return db.first<AppealSession>(
		`SELECT c.id AS caseId, c.user_id AS userId FROM appeal_sessions s
		 JOIN moderation_cases c ON c.id = s.case_id
		 WHERE s.id = ? AND s.expires_at > ? AND c.user_id IS NOT NULL`,
		await keyedHash(env.DATA_KEY, 'appeal-session', token),
		now
	);
}

export async function startAppealSession(
	env: Env,
	user: string,
	caseId: string | null,
	clear: string[],
	now = Date.now()
): Promise<Response | null> {
	const db = new Db(env.DB);
	const target = await db.first<{ id: string }>(
		`SELECT c.id FROM moderation_cases c JOIN moderation_actions m ON m.id = c.id
		 WHERE c.user_id = ? AND m.action IN ('ban_a', 'ban_b') AND ${caseId ? 'c.id = ?' : 'c.lifted_at IS NULL'}
		 ORDER BY c.id DESC LIMIT 1`,
		user,
		...(caseId ? [caseId] : [])
	);
	if (!target) return null;
	const token = randomToken(32);
	await db.run(
		'INSERT INTO appeal_sessions (id, case_id, expires_at) VALUES (?, ?, ?)',
		await keyedHash(env.DATA_KEY, 'appeal-session', token),
		target.id,
		now + APPEAL_TTL
	);
	return redirect('/appeal/' + target.id, [
		...clear,
		clearCookie(SESSION_COOKIE),
		setCookie(APPEAL_COOKIE, token, APPEAL_TTL / 1000)
	]);
}
