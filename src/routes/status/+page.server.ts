// Status page: whether Cleed answers, and when each scheduled job last ran (no job output).
import { env } from 'cloudflare:workers';
import { jobRuns } from '#lib/server/job-runs.ts';
import type { PageServerLoad } from './$types';

// Plain names and expected intervals (minutes) for the jobs members would notice.
const JOBS: Record<string, { name: string; every: number }> = {
	'notify-flush': { name: 'Notifications', every: 10 },
	'moderation-recheck': { name: 'Moderation checks', every: 20 },
	'hot-scores': { name: 'Top feed scores', every: 60 },
	'dm-compact': { name: 'Message storage', every: 15 },
	'daily-reset': { name: 'Daily clean-up', every: 1440 },
	'news-sources': { name: 'News updates', every: 30 }
};

export const load: PageServerLoad = async ({ setHeaders }) => {
	setHeaders({ 'cache-control': 'public, max-age=60' });
	const now = Date.now();
	let runs: Awaited<ReturnType<typeof jobRuns>> = [];
	let dbOk = true;
	try {
		runs = await jobRuns(env.DB);
	} catch {
		dbOk = false;
	}
	const jobs = Object.entries(JOBS).map(([key, info]) => {
		const run = runs.find((r) => r.name === key);
		const late = !run || now - run.last_run > 2 * info.every * 60_000;
		return {
			name: info.name,
			lastRun: run?.last_run ?? null,
			state: !run ? 'unknown' : !run.ok ? 'failing' : late ? 'late' : 'ok'
		};
	});
	return { dbOk, jobs, checkedAt: now };
};
