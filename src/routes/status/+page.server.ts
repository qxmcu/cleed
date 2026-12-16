// Status page: whether Cleed answers, and when each scheduled job last ran (no job output).
import { env } from 'cloudflare:workers';
import { jobRuns } from '#lib/server/job-runs.ts';
import type { PageServerLoad } from './$types';

// Plain names and expected intervals (minutes) for the jobs members would notice.
const JOBS: Record<string, { name: string; every: number }> = {
	'notify-flush': { name: 'Notifications', every: 10 },
	'moderation-recheck': { name: 'Moderation checks', every: 20 },
	'hot-scores': { name: 'Top feed scores', every: 60 },
	'discover-top': { name: 'Discover builds badges', every: 60 },
	'dm-compact': { name: 'Message storage', every: 15 },
	'daily-reset': { name: 'Daily clean-up', every: 1440 },
	// News arrives through signed /api/ingest calls, not /api/jobs; its last run is the newest
	// fetch time across the (few) news sources.
	'news-ingest': { name: 'News updates', every: 30 }
};

export const load: PageServerLoad = async ({ setHeaders }) => {
	setHeaders({ 'cache-control': 'public, max-age=60' });
	const now = Date.now();
	let runs: Awaited<ReturnType<typeof jobRuns>> = [];
	let dbOk = true;
	try {
		const [jobs, news] = await Promise.all([
			jobRuns(env.DB),
			env.DB.prepare('SELECT MAX(last_fetch_at) AS at FROM news_sources').first<{
				at: number | null;
			}>()
		]);
		runs = jobs;
		if (news?.at)
			runs = [
				...runs,
				{
					name: 'news-ingest',
					last_run: news.at,
					ok: 1,
					status: 200,
					ms: 0,
					summary: '',
					source: 'actions',
					last_ok: news.at,
					runs: 1
				}
			];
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
