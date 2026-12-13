// Calls one scheduled-job endpoint on the Worker, signed with JOBS_HMAC_KEY.
// Usage: JOBS_HMAC_KEY=… node scripts/job.ts notify-flush|daily-reset|ban-sync|ship-friday|moderation-recheck|grievance-escalate|dm-compact|email-test|hot-scores|job-status [origin]
// SHIP_FRIDAY_WEEK=2026-W50 re-scores a given week instead of last week.
import { createHmac } from 'node:crypto';

const name = process.argv[2] ?? '';
if (
	![
		'notify-flush',
		'daily-reset',
		'ban-sync',
		'ship-friday',
		'moderation-recheck',
		'grievance-escalate',
		'dm-compact',
		'email-test',
		'hot-scores',
		'job-status'
	].includes(name)
) {
	console.error(
		'usage: node scripts/job.ts notify-flush|daily-reset|ban-sync|ship-friday|moderation-recheck|grievance-escalate|dm-compact|email-test|hot-scores|job-status [origin]'
	);
	process.exit(2);
}
const secret = process.env.JOBS_HMAC_KEY;
if (!secret) {
	console.error('JOBS_HMAC_KEY is not set');
	process.exit(2);
}
const origin = process.argv[3] ?? 'https://cleed.fyi';
const path = `/api/jobs/${name}`;
const week = process.env.SHIP_FRIDAY_WEEK;
const body = name === 'ship-friday' && week ? JSON.stringify({ week }) : '';
const ts = String(Date.now());
const sig = createHmac('sha256', secret).update(`${ts}.POST.${path}.${body}`).digest('hex');
const res = await fetch(origin + path, {
	method: 'POST',
	headers: {
		// A string body defaults to text/plain, which SvelteKit rejects as a cross-site form post.
		'content-type': 'application/json',
		'x-cleed-timestamp': ts,
		'x-cleed-signature': sig
	},
	body
});
const text = await res.text();
console.log(
	`${name}: ${res.status} ${name === 'job-status' ? text.slice(0, 4000) : text.slice(0, 500)}`
);
if (!res.ok) process.exit(1);
