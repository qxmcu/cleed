// Thin wrapper over the Workers Rate Limiting binding (no D1 or KV cost).
import { errors } from './errors.ts';
import { isUnverifiedNew } from './permissions.ts';
import type { SessionUser } from './auth/session.ts';

export type RateLimiter = { limit(opts: { key: string }): Promise<{ success: boolean }> };

/** Keys are namespaced, e.g. `user:01H…` or `ip:203.0.113.9`. Throws 429 when over the limit. */
export async function enforceRateLimit(limiter: RateLimiter, key: string): Promise<void> {
	const { success } = await limiter.limit({ key });
	if (!success) throw errors.tooManyRequests(30);
}

/**
 * Per-member write limit for posts, comments and reports. Unverified new accounts also go
 * through the stricter RL_WRITE_NEW limit (5 a minute) for their first 7 days.
 */
export async function enforceWriteLimit(
	env: Env,
	me: Pick<SessionUser, 'id' | 'humanCheck' | 'createdAt'>,
	now = Date.now()
): Promise<void> {
	await enforceRateLimit(env.RL_WRITE, `user:${me.id}`);
	if (isUnverifiedNew(me, now)) await enforceRateLimit(env.RL_WRITE_NEW, `user:${me.id}`);
}
