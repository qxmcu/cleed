import { describe, expect, it } from 'vitest';
import { CRONS, dueJobs } from '../../workers/cron/schedule.ts';
import { runJob } from '../../workers/cron/index.ts';
import { verifyJob } from '#lib/server/jobs.ts';

const at = (h: number, m: number, s = 0) => Date.UTC(2026, 11, 14, h, m, s);

describe('cleed-cron schedule', () => {
	it('uses at most 5 Cron Triggers (free plan)', () => {
		expect(Object.keys(CRONS).length).toBeLessThanOrEqual(5);
	});

	it('runs each job at its interval across one hour', () => {
		const counts = new Map<string, number>();
		for (let m = 0; m < 60; m += 5)
			for (const j of dueJobs(CRONS.every5, at(3, m))) counts.set(j, (counts.get(j) ?? 0) + 1);
		expect(Object.fromEntries(counts)).toEqual({
			'notify-flush': 6,
			'group-notify': 6,
			'grievance-escalate': 4,
			'dm-compact': 4,
			'moderation-recheck': 3,
			'ban-sync': 1,
			'hot-scores': 1,
			'discover-top': 1
		});
	});

	it('tolerates a trigger that fires a few seconds late', () => {
		expect(dueJobs(CRONS.every5, at(3, 14, 58))).toEqual(dueJobs(CRONS.every5, at(3, 15)));
		expect(dueJobs(CRONS.every5, at(3, 0, 20))).toContain('notify-flush');
	});

	it('maps the daily and weekly triggers', () => {
		expect(dueJobs(CRONS.daily, at(18, 35))).toEqual(['daily-reset']);
		expect(dueJobs(CRONS.weekly, at(4, 30))).toEqual(['ship-friday']);
		expect(dueJobs('1 2 3 4 5', at(0, 0))).toEqual([]);
	});

	it('signs each call the way /api/jobs verifies it', async () => {
		let seen: Request | null = null;
		const CLEED = {
			fetch: async (url: string, init: RequestInit) => {
				seen = new Request(url, init);
				return Response.json({ ok: true });
			}
		} as unknown as Fetcher;
		expect(await runJob({ CLEED, JOBS_HMAC_KEY: 'k' }, 'notify-flush')).toBe(true);
		const req = seen! as Request;
		expect(new URL(req.url).pathname).toBe('/api/jobs/notify-flush');
		expect(req.headers.get('x-cleed-job-source')).toBe('cron');
		expect(
			await verifyJob('k', {
				method: 'POST',
				path: '/api/jobs/notify-flush',
				ts: req.headers.get('x-cleed-timestamp') ?? undefined,
				sig: req.headers.get('x-cleed-signature') ?? undefined,
				body: ''
			})
		).toBe(true);
	});
});
