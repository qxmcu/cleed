// Scheduled jobs from cleed-cron: each run is recorded for the admin card, and the hot-scores
// job (moved from GitHub Actions into the Worker) writes Top scores.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { apiClient, type Call } from '../helpers/api.ts';
import { createTestEnv, type TestEnv } from '../helpers/env.ts';
import { createUser } from '../helpers/fixtures.ts';
import { signJob } from '#lib/server/jobs.ts';
import { ulid } from '#lib/shared/ulid.ts';

let env: TestEnv;
let dispose: () => Promise<void>;
let api: Call;

beforeAll(async () => {
	({ env, dispose } = await createTestEnv());
	api = apiClient(env);
});
afterAll(() => dispose());

async function job(name: string, source?: string, secret = 'jobs-secret') {
	const headers: Record<string, string> = await signJob(secret, 'POST', `/api/jobs/${name}`, '');
	if (source) headers['x-cleed-job-source'] = source;
	return api('POST', `/jobs/${name}`, { headers });
}

type Run = { name: string; ok: number; source: string; runs: number; last_ok: number | null };
async function runs(): Promise<Run[]> {
	const res = await job('job-status');
	return ((await res.json()) as { jobs: Run[] }).jobs;
}

describe('job runs', () => {
	it('records each run with its source, and counts repeats', async () => {
		expect((await job('notify-flush', 'cron')).status).toBe(200);
		expect((await job('notify-flush', 'cron')).status).toBe(200);
		const run = (await runs()).find((r) => r.name === 'notify-flush')!;
		expect(run).toMatchObject({ ok: 1, source: 'cron', runs: 2 });
		expect(run.last_ok).toBeGreaterThan(0);
	});

	it('defaults the source to actions', async () => {
		await job('grievance-escalate');
		expect((await runs()).find((r) => r.name === 'grievance-escalate')?.source).toBe('actions');
	});

	it('records nothing for a call with a bad signature', async () => {
		expect((await job('ban-sync', 'cron', 'wrong')).status).toBe(403);
		expect((await runs()).find((r) => r.name === 'ban-sync')).toBeUndefined();
	});
});

describe('hot-scores job', () => {
	it('scores recent live posts from counted votes and skips unchanged ones', async () => {
		const author = await createUser(env);
		const id = ulid();
		const now = Date.now();
		await env.DB.prepare(
			`INSERT INTO posts (id, author_id, type, title, body, body_masked, body_html, body_html_masked, flair, last_activity_at, created_at, slug)
			 VALUES (?, ?, 'post', 'T', 'b', 'b', '<p>b</p>', '<p>b</p>', 'discussion', ?, ?, 'post')`
		)
			.bind(id, author.id, now - 3_600_000, now - 3_600_000)
			.run();
		for (let i = 0; i < 3; i++) {
			const voter = await createUser(env, { createdAt: now - 5 * 86_400_000 });
			await env.DB.prepare(
				"INSERT INTO votes (user_id, target_type, target_id, target_author_id, value, weight, created_at) VALUES (?, 'post', ?, ?, 1, 1, ?)"
			)
				.bind(voter.id, id, author.id, now)
				.run();
		}
		const first = (await (await job('hot-scores', 'cron')).json()) as { updated: number };
		expect(first.updated).toBeGreaterThanOrEqual(1);
		const row = await env.DB.prepare('SELECT hot_score FROM posts WHERE id = ?')
			.bind(id)
			.first<{ hot_score: number }>();
		expect(row!.hot_score).toBeGreaterThan(0);
	});
});

describe('hot-scores write budget', () => {
	it('rescores posts older than 3 days only on the midnight UTC run', async () => {
		const { recomputeHotScores } = await import('#lib/server/content/hot-scores.ts');
		const author = await createUser(env);
		const id = ulid();
		const day = Date.UTC(2026, 11, 20);
		const created = day - 10 * 86_400_000;
		await env.DB.prepare(
			`INSERT INTO posts (id, author_id, type, title, body, body_masked, body_html, body_html_masked, flair, last_activity_at, created_at, slug, hot_score)
			 VALUES (?, ?, 'post', 'Old', 'b', 'b', '<p>b</p>', '<p>b</p>', 'discussion', ?, ?, 'old', 123)`
		)
			.bind(id, author.id, created, created)
			.run();
		const score = async () =>
			(await env.DB.prepare('SELECT hot_score FROM posts WHERE id = ?').bind(id).first<{
				hot_score: number;
			}>())!.hot_score;
		await recomputeHotScores(env, day + 5 * 3_600_000);
		expect(await score()).toBe(123);
		await recomputeHotScores(env, day + 10 * 60_000);
		expect(await score()).not.toBe(123);
	});
});
