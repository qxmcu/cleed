// Records the last run of each scheduled job (one upserted row per job) for the admin card.
export type JobRun = {
	name: string;
	last_run: number;
	ok: number;
	status: number;
	ms: number;
	summary: string;
	source: string;
	last_ok: number | null;
	runs: number;
};

export const JOB_SOURCE_HEADER = 'x-cleed-job-source';

export async function recordJobRun(
	db: D1Database,
	run: { name: string; ok: boolean; status: number; ms: number; summary: string; source: string },
	now = Date.now()
) {
	const source = run.source === 'cron' || run.source === 'actions' ? run.source : 'unknown';
	await db
		.prepare(
			`INSERT INTO job_runs (name, last_run, ok, status, ms, summary, source, last_ok, runs)
			 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, CASE WHEN ?3 = 1 THEN ?2 END, 1)
			 ON CONFLICT (name) DO UPDATE SET last_run = ?2, ok = ?3, status = ?4, ms = ?5, summary = ?6,
			   source = ?7, last_ok = CASE WHEN ?3 = 1 THEN ?2 ELSE last_ok END, runs = runs + 1`
		)
		.bind(run.name, now, run.ok ? 1 : 0, run.status, run.ms, run.summary.slice(0, 300), source)
		.run();
}

export async function jobRuns(db: D1Database): Promise<JobRun[]> {
	const { results } = await db
		.prepare('SELECT * FROM job_runs ORDER BY name LIMIT 50')
		.all<JobRun>();
	return results;
}
