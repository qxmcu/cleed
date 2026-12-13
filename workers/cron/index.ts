// cleed-cron: Cloudflare Cron Triggers for Cleed's time-critical jobs. Each due job is a POST to
// the main Worker's /api/jobs/<name> over a service binding, signed with JOBS_HMAC_KEY exactly
// as GitHub Actions signs it. The main Worker records each run for the admin card.
import { dueJobs } from './schedule.ts';

type Env = { CLEED: Fetcher; JOBS_HMAC_KEY: string };

const ORIGIN = 'https://cleed.fyi';

async function hmacHex(secret: string, message: string): Promise<string> {
	const key = await crypto.subtle.importKey(
		'raw',
		new TextEncoder().encode(secret),
		{ name: 'HMAC', hash: 'SHA-256' },
		false,
		['sign']
	);
	const sig = new Uint8Array(
		await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message))
	);
	return Array.from(sig, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function runJob(env: Env, name: string, now = Date.now()) {
	const path = `/api/jobs/${name}`;
	const ts = String(now);
	const sig = await hmacHex(env.JOBS_HMAC_KEY, `${ts}.POST.${path}.`);
	const res = await env.CLEED.fetch(ORIGIN + path, {
		method: 'POST',
		headers: {
			'content-type': 'application/json',
			'x-cleed-timestamp': ts,
			'x-cleed-signature': sig,
			'x-cleed-job-source': 'cron'
		}
	});
	const text = (await res.text()).slice(0, 300);
	console.log(JSON.stringify({ event: 'cron_job', job: name, status: res.status, result: text }));
	return res.ok;
}

export default {
	async scheduled(event, env, ctx) {
		const jobs = dueJobs(event.cron, event.scheduledTime);
		ctx.waitUntil(
			(async () => {
				// One at a time: each job is a few D1 queries, and order keeps the logs readable.
				for (const name of jobs) {
					try {
						await runJob(env, name);
					} catch (err) {
						console.log(
							JSON.stringify({
								event: 'cron_job_error',
								job: name,
								error: String(err).slice(0, 200)
							})
						);
					}
				}
			})()
		);
	},
	// No public routes.
	async fetch() {
		return new Response('Not found', { status: 404 });
	}
} satisfies ExportedHandler<Env>;
