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
