// Thin wrapper over the Workers Rate Limiting binding (no D1 or KV cost).
import { errors } from './errors.ts';

export type RateLimiter = { limit(opts: { key: string }): Promise<{ success: boolean }> };

/** Keys are namespaced, e.g. `user:01H…` or `ip:203.0.113.9`. Throws 429 when over the limit. */
export async function enforceRateLimit(limiter: RateLimiter, key: string): Promise<void> {
	const { success } = await limiter.limit({ key });
	if (!success) throw errors.tooManyRequests(30);
}
