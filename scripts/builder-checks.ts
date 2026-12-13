// Builder bio checks, run by GitHub Actions (build-spec › Key user flow 4): asks the Worker for
// open checks, fetches each Behance / Dribbble / itch.io profile page once and reports whether
// the member's code is on it. Usage: JOBS_HMAC_KEY=… node scripts/builder-checks.ts [origin]
import { createHmac } from 'node:crypto';

const secret = process.env.JOBS_HMAC_KEY;
if (!secret) {
	console.error('JOBS_HMAC_KEY is not set');
	process.exit(2);
}
const origin = process.argv[2] ?? 'https://cleed.qxmcu.workers.dev';
const PROFILE = /^https:\/\/((www\.)?behance\.net|dribbble\.com|[a-z0-9-]{2,40}\.itch\.io)(\/|$)/;
const MAX_BYTES = 1024 * 1024;

async function call(path: string, body: string) {
	const ts = String(Date.now());
	const sig = createHmac('sha256', secret!).update(`${ts}.POST.${path}.${body}`).digest('hex');
	const res = await fetch(origin + path, {
		method: 'POST',
		headers: {
			'content-type': 'application/json',
			'x-cleed-timestamp': ts,
			'x-cleed-signature': sig
		},
		body
	});
	if (!res.ok) throw new Error(`${path}: ${res.status} ${(await res.text()).slice(0, 200)}`);
	return res.json();
}

async function fetchPage(url: string): Promise<string | null> {
	if (!PROFILE.test(url)) return null;
	try {
		const res = await fetch(url, {
			redirect: 'error',
			signal: AbortSignal.timeout(8000),
			headers: { accept: 'text/html', 'user-agent': 'CleedBuilderCheck/1.0' }
		});
		if (!res.ok || !res.body) return null;
		const reader = res.body.getReader();
		const chunks: Uint8Array[] = [];
		let total = 0;
		while (total < MAX_BYTES) {
			const { done, value } = await reader.read();
			if (done) break;
			chunks.push(value);
			total += value.byteLength;
		}
		await reader.cancel().catch(() => {});
		return Buffer.concat(chunks).subarray(0, MAX_BYTES).toString('utf8');
	} catch {
		return null;
	}
}

const { checks } = (await call('/api/jobs/builder-checks', '')) as {
	checks: { id: string; url: string; code: string }[];
};
const results = [];
for (const check of checks) {
	const html = await fetchPage(check.url);
	const found =
		html !== null && new RegExp(`(^|[^A-Za-z0-9-])${check.code}($|[^A-Za-z0-9-])`).test(html);
	results.push({ id: check.id, found, reachable: html !== null });
}
if (results.length) {
	const out = await call('/api/jobs/builder-checks/results', JSON.stringify({ results }));
	console.log(`builder-checks: ${JSON.stringify(out)}`);
} else console.log('builder-checks: nothing to check');
