// Admin protection without Cloudflare Zero Trust (it needs a card on the account):
// - the admin role is checked on the server for every /admin page and /api/admin/* call (as before);
// - the session must come from an OAuth sign-in, or a re-confirmed linked provider, within the
//   last 24 hours; otherwise pages redirect to /reauth/admin and come back, and the API answers
//   401 reauth_required;
// - every admin session start (sign-in or re-confirm) alerts the founder by Telegram and push,
//   with the time and device, never the IP address.
import { safeNext } from '../http.ts';
import { deliver } from '../notify/deliver.ts';
import { ApiError } from '../errors.ts';
import type { SessionUser, UserPrefs } from './session.ts';

export const ADMIN_FRESH_MS = 24 * 3_600_000;
export const ADMIN_REAUTH_PATH = '/reauth/admin';

/** When the session last proved a provider sign-in (sign-in or re-confirm). */
export function lastSignIn(me: Pick<SessionUser, 'signedInAt' | 'reauthAt'>): number {
	return Math.max(me.signedInAt ?? 0, me.reauthAt ?? 0);
}

export function adminFresh(
	me: Pick<SessionUser, 'signedInAt' | 'reauthAt'>,
	now = Date.now()
): boolean {
	return now - lastSignIn(me) < ADMIN_FRESH_MS;
}

/** A path inside /admin to come back to, or /admin. */
export function adminNext(next: string | null | undefined): string {
	const path = safeNext(next);
	return /^\/admin(?:[/?#]|$)/.test(path) ? path : '/admin';
}

export const adminReauthUrl = (next: string) =>
	`${ADMIN_REAUTH_PATH}?next=${encodeURIComponent(adminNext(next))}`;

export const reauthRequired = () =>
	new ApiError(401, 'reauth_required', 'Sign in again to use admin tools (once every 24 hours).');

const IST_MS = 330 * 60_000;
const pad = (n: number) => String(n).padStart(2, '0');
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "15 Dec 2026, 13:05 IST (07:35 UTC)" — Cleed shows times in IST with UTC in brackets. */
export function alertTime(at: number): string {
	const ist = new Date(at + IST_MS);
	const utc = new Date(at);
	return `${ist.getUTCDate()} ${MONTHS[ist.getUTCMonth()]} ${ist.getUTCFullYear()}, ${pad(ist.getUTCHours())}:${pad(ist.getUTCMinutes())} IST (${pad(utc.getUTCHours())}:${pad(utc.getUTCMinutes())} UTC)`;
}

/**
 * Tells the founder an admin session started. Sent to the founder whichever admin signed in
 * (to the admin themself if no founder is set). Push and Telegram only, ignoring quiet hours.
 */
export async function alertAdminSession(
	env: Env,
	admin: { id: string; handle: string },
	device: string,
	how: 'sign-in' | 're-confirm',
	now = Date.now()
): Promise<void> {
	const founder = await env.DB.prepare(
		"SELECT id, prefs FROM users WHERE is_founder = 1 AND role = 'admin' LIMIT 1"
	).first<{ id: string; prefs: string }>();
	const to =
		founder ??
		(await env.DB.prepare('SELECT id, prefs FROM users WHERE id = ?')
			.bind(admin.id)
			.first<{ id: string; prefs: string }>());
	if (!to) return;
	let prefs: UserPrefs;
	try {
		prefs = JSON.parse(to.prefs || '{}') as UserPrefs;
	} catch {
		prefs = {};
	}
	const verb = how === 'sign-in' ? 'Admin sign-in' : 'Admin access re-confirmed';
	await deliver(
		env,
		{
			userId: to.id,
			type: 'admin_signin',
			prefs,
			text: `${verb}: @${admin.handle} on ${device}, ${alertTime(now)}. Not you? Sign out everywhere in Settings › Sessions.`,
			url: '/settings/sessions',
			groupKey: null
		},
		now
	);
}
