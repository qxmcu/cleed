// Server-side Turnstile check (the only third-party script Cleed loads).
import { outboundFetch } from './outbound.ts';

export async function verifyTurnstile(
	env: Env,
	token: string | null,
	ip: string
): Promise<boolean> {
	if (!token || token.length > 2048 || !env.TURNSTILE_SECRET_KEY) return false;
	try {
		const res = await outboundFetch(
			env,
			'https://challenges.cloudflare.com/turnstile/v0/siteverify',
			{
				method: 'POST',
				headers: { 'content-type': 'application/x-www-form-urlencoded' },
				body: new URLSearchParams({
					secret: env.TURNSTILE_SECRET_KEY,
					response: token,
					remoteip: ip
				})
			},
			3000
		);
		if (!res.ok) return false;
		const body = (await res.json()) as { success?: unknown };
		return body.success === true;
	} catch {
		return false;
	}
}

export type HumanCheck = 'passed' | 'unverified';

/**
 * Fail-open human check for a new account's first post. Returns null when the member was
 * already checked (or is an admin). A missing or failed token never blocks the post: the
 * caller holds it for review and the account gets the stricter new-account limits.
 */
export async function firstPostHumanCheck(
	env: Env,
	me: { humanCheck: HumanCheck | null; role: 'member' | 'admin' },
	token: string | null,
	ip: string
): Promise<HumanCheck | null> {
	if (me.humanCheck !== null || me.role === 'admin') return null;
	return (await verifyTurnstile(env, token, ip)) ? 'passed' : 'unverified';
}

export function readTurnstileToken(v: unknown): string | null {
	return typeof v === 'string' && v.length > 0 && v.length <= 2048 ? v : null;
}

export type TurnstileConfig = { siteKey: string; script: string };

/**
 * What the browser needs to run the first-post check, or null when no check is due.
 * Local development and tests use a stand-in widget served by the app (/dev/turnstile-stub).
 */
export function turnstileFor(
	env: Env,
	me: { humanCheck: HumanCheck | null; role: 'member' | 'admin' }
): TurnstileConfig | null {
	if (me.humanCheck !== null || me.role === 'admin') return null;
	if (env.TURNSTILE_SITE_KEY)
		return {
			siteKey: env.TURNSTILE_SITE_KEY,
			script: 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
		};
	if (env.APP_ENV === 'development') return { siteKey: 'dev', script: '/dev/turnstile-stub' };
	return null;
}
