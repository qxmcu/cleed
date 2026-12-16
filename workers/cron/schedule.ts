// Which jobs run on each Cron Trigger of the cleed-cron Worker. The free plan allows 5 triggers,
// so one every-5-minutes trigger fans out by minute, plus the daily and weekly ones.
export const CRONS = {
	every5: '*/5 * * * *',
	daily: '35 18 * * *', // 00:05 IST
	weekly: '30 4 * * 1' // Monday 10:00 IST
} as const;

export type JobName =
	| 'notify-flush'
	| 'group-notify'
	| 'grievance-escalate'
	| 'dm-compact'
	| 'moderation-recheck'
	| 'ban-sync'
	| 'hot-scores'
	| 'discover-top'
	| 'daily-reset'
	| 'ship-friday';

/** Jobs due for a trigger that fired at `at` (epoch ms, UTC). */
export function dueJobs(cron: string, at: number): JobName[] {
	if (cron === CRONS.daily) return ['daily-reset'];
	if (cron === CRONS.weekly) return ['ship-friday'];
	if (cron !== CRONS.every5) return [];
	// Round to the nearest 5-minute slot: triggers can fire a few seconds late.
	const m = (Math.round(new Date(at).getUTCMinutes() / 5) * 5) % 60;
	const jobs: JobName[] = [];
	if (m % 10 === 0) jobs.push('notify-flush'); // every 10 minutes
	if (m % 10 === 5) jobs.push('group-notify'); // every 10 minutes, between flushes
	if (m % 15 === 0) jobs.push('grievance-escalate'); // every 15 minutes
	if (m % 15 === 5) jobs.push('dm-compact'); // every 15 minutes
	if (m % 20 === 10) jobs.push('moderation-recheck'); // every 20 minutes (Track A auto-lift)
	if (m === 15) jobs.push('ban-sync'); // hourly
	if (m === 40) jobs.push('hot-scores'); // hourly
	if (m === 25) jobs.push('discover-top'); // hourly (top-4 badges on Discover builds)
	return jobs;
}
