// Scheduled jobs run in GitHub Actions and call /api/jobs/* signed with JOBS_HMAC_KEY:
// signature = hex HMAC-SHA256 of "<timestamp>.<METHOD>.<path>.<body>", timestamp in ms,
// accepted within 5 minutes (same rule as /api/ingest).
import { hmacHex, timingSafeEqual } from './keys.ts';

export const JOB_WINDOW_MS = 5 * 60_000;
export const TS_HEADER = 'x-cleed-timestamp';
export const SIG_HEADER = 'x-cleed-signature';

export function jobMessage(ts: string, method: string, path: string, body: string) {
	return `${ts}.${method.toUpperCase()}.${path}.${body}`;
}

export async function signJob(
	secret: string,
	method: string,
	path: string,
	body: string,
	now = Date.now()
) {
	const ts = String(now);
	return {
		[TS_HEADER]: ts,
		[SIG_HEADER]: await hmacHex(secret, jobMessage(ts, method, path, body))
	};
}

export async function verifyJob(
	secret: string | undefined,
	req: {
		method: string;
		path: string;
		ts: string | undefined;
		sig: string | undefined;
		body: string;
	},
	now = Date.now()
): Promise<boolean> {
	if (!secret || !req.ts || !req.sig || !/^\d{13}$/.test(req.ts)) return false;
	if (Math.abs(now - Number(req.ts)) > JOB_WINDOW_MS) return false;
	const expected = await hmacHex(secret, jobMessage(req.ts, req.method, req.path, req.body));
	return timingSafeEqual(expected, req.sig.toLowerCase());
}
