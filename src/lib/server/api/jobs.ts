// /api/jobs/*: scheduled jobs (notification outbox, daily counter reset, ban-list sync and the
// weekly Ship Friday scoring).
// The cleed-cron Worker (Cron Triggers) calls the time-critical ones and GitHub Actions the rest
// (news ingest, builder checks, manual runs), all signed with JOBS_HMAC_KEY.
import { pruneDms } from '../dm/retention.ts';
import { GROUP_NOTIFY_JOB, notifyGroups } from '../dm/service.ts';
import { compactDms, pruneDmMedia } from '../dm/storage.ts';
import { drainMediaTrash } from '../media/release.ts';
import { clearBacklog } from '../moderation/review.ts';
import { dailyCount } from '../moderation/metrics.ts';
import { expireTrackA } from '../moderation/cases.ts';
import { endExpiredCooloffs } from '../auth/session.ts';
import { Hono } from 'hono';
import type { ApiEnv } from './app.ts';
import { errors } from '../errors.ts';
import { SIG_HEADER, TS_HEADER, verifyJob } from '../jobs.ts';
import { flushOutbox } from '../notify/flush.ts';
import { istWeek, scoreWeek, weekBounds } from '../content/ship-friday.ts';
import { pendingChecks, recordResults } from '../content/builder-checks.ts';
import { expireRequests } from '../consent/teen.ts';
import { promoteAdults, remindInactive, wipeDueAccounts } from '../account.ts';
import { escalateGrievances } from '../legal/grievances.ts';
import { enabledSources, pruneNews } from '../news/ingest.ts';
import { sendSecurityTestEmail } from '../security-email.ts';
import { retryEmails } from '../email.ts';
import { JOB_SOURCE_HEADER, jobRuns, recordJobRun } from '../job-runs.ts';
import { recomputeHotScores } from '../content/hot-scores.ts';
import { refreshDiscoverTop } from '../content/discover-top.ts';

export function jobRoutes() {
	const r = new Hono<ApiEnv>();

	r.use('/jobs/*', async (c, next) => {
		const body = await c.req.text();
		const ok = await verifyJob(c.env.JOBS_HMAC_KEY, {
			method: c.req.method,
			path: new URL(c.req.url).pathname,
			ts: c.req.header(TS_HEADER),
			sig: c.req.header(SIG_HEADER),
			body
		});
		if (!ok) throw errors.forbidden();
		const started = Date.now();
		await next();
		// Last run per job for the admin card. A failed write here never fails the job.
		try {
			const res = c.res.clone();
			await recordJobRun(c.env.DB, {
				name: new URL(c.req.url).pathname.replace(/^\/api\/jobs\//, '').slice(0, 40),
				ok: res.ok,
				status: res.status,
				ms: Date.now() - started,
				summary: (await res.text()).slice(0, 300),
				source: c.req.header(JOB_SOURCE_HEADER) ?? 'actions'
			});
		} catch (err) {
			console.log(
				JSON.stringify({ level: 'warn', event: 'job_run_record_failed', error: String(err) })
			);
		}
	});

	// Last run and result of every job (Run workflow › job-status), for checks from Actions.
	r.post('/jobs/job-status', async (c) => c.json({ jobs: await jobRuns(c.env.DB) }));

	// Hourly: Top scores for posts from the last 30 days.
	r.post('/jobs/hot-scores', async (c) => c.json(await recomputeHotScores(c.env)));

	// Hourly: who holds a top-4 spot on Discover builds; 24 hours earns a README badge.
	r.post('/jobs/discover-top', async (c) => c.json(await refreshDiscoverTop(c.env)));

	// News ingest (every 30 minutes): the allowlist to fetch, then the 30-day clean-up.
	r.post('/jobs/news-sources', async (c) => c.json({ sources: await enabledSources(c.env) }));
	r.post('/jobs/news-prune', async (c) => c.json(await pruneNews(c.env)));

	// Weekly, Monday 10:00 IST: rank last week's entries. The body may name a week to re-run
	// (scoring is idempotent; Marks, karma and notifications go out on the first run only).
	r.post('/jobs/ship-friday', async (c) => {
		const now = Date.now();
		const raw = await c.req.text();
		let week = istWeek(now - 7 * 86_400_000);
		if (raw) {
			let picked: unknown;
			try {
				picked = (JSON.parse(raw) as { week?: unknown }).week;
			} catch {
				picked = null;
			}
			if (typeof picked !== 'string' || !weekBounds(picked)) throw errors.notFound();
			week = picked;
		}
		return c.json(await scoreWeek(c.env, week, now));
	});

	// Builder bio checks (Behance, Dribbble, itch.io): Actions asks for the open checks, fetches
	// each profile page and posts back what it found.
	r.post('/jobs/builder-checks', async (c) => c.json({ checks: await pendingChecks(c.env) }));
	r.post('/jobs/builder-checks/results', async (c) => {
		let parsed: unknown;
		try {
			parsed = JSON.parse(await c.req.text());
		} catch {
			parsed = null;
		}
		const list = (parsed as { results?: unknown } | null)?.results;
		if (!Array.isArray(list)) throw errors.badRequest('results must be a list', 'results');
		const results = list.flatMap((x) => {
			const o = x as { id?: unknown; found?: unknown; reachable?: unknown };
			return typeof o.id === 'string'
				? [{ id: o.id, found: o.found === true, reachable: o.reachable === true }]
				: [];
		});
		return c.json(await recordResults(c.env, results));
	});

	// Run by hand: sends a test security email to each admin and reports Resend's delivery
	// status (never the addresses), to confirm the email provider works end to end.
	r.post('/jobs/email-test', async (c) => c.json(await sendSecurityTestEmail(c.env)));

	r.post('/jobs/notify-flush', async (c) => c.json(await flushOutbox(c.env)));
	// Group messages and invites: queued members are told a few at a time; the pushes go out
	// with the next notify-flush (7·M10). The same run retries emails Resend didn't take (7·L7).
	r.post('/jobs/group-notify', async (c) =>
		c.json({
			notified: await notifyGroups(c.env, { budget: GROUP_NOTIFY_JOB, flush: false }),
			emails: await retryEmails(c.env)
		})
	);

	// Daily: clear date-keyed counters older than 2 days and notifications older than 30 days.
	r.post('/jobs/daily-reset', async (c) => {
		const now = Date.now();
		const res = await c.env.DB.batch([
			c.env.DB.prepare(
				"DELETE FROM counters WHERE (key LIKE 'karma_up:%' OR key LIKE 'push_last:%' OR key LIKE 'ai_neurons:%' OR key LIKE 'ai_suggest_neurons:%' OR key LIKE 'signup_queue:%' OR key LIKE 'first_post:%' OR key LIKE 'push_failures:%' OR key LIKE 'kv_writes:%' OR key LIKE 'work_email:%' OR key LIKE 'b2_calls:%' OR key LIKE 'b2_get:%' OR key LIKE 'b2_errors:%' OR key LIKE 'media_paused:%' OR key LIKE 'uploads:%') AND created_at < ?"
			).bind(now - 2 * 86_400_000),
			c.env.DB.prepare('DELETE FROM notifications WHERE created_at < ?').bind(
				now - 30 * 86_400_000
			),
			c.env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now),
			c.env.DB.prepare('DELETE FROM appeal_sessions WHERE expires_at < ?').bind(now),
			c.env.DB.prepare('DELETE FROM consent_outcomes WHERE expires_at < ?').bind(now),
			c.env.DB.prepare('DELETE FROM data_exports WHERE expires_at < ?').bind(now)
		]);
		// Teen sign-ups whose parent link ran out, accounts past their 14-day grace, and the
		// 3-monthly rules reminder by email for members who haven't visited (Takedown deadlines).
		// Each step runs on its own: one failure (for example a bad email address in the reminders)
		// must not stop retention, media expiry or account wiping for everyone else.
		const failed: string[] = [];
		const step = async <T extends object>(name: string, run: () => Promise<T>) => {
			try {
				return await run();
			} catch (err) {
				failed.push(name);
				console.error(
					JSON.stringify({ level: 'error', job: 'daily-reset', step: name, message: String(err) })
				);
				return {} as Partial<T>;
			}
		};
		const cooloffsEnded = await step('cooloffs', async () => ({
			cooloffsEnded: await endExpiredCooloffs(c.env.DB, now)
		}));
		const dms = await step('dms', () => pruneDms(c.env, now));
		const dmMedia = await step('dm-media', () => pruneDmMedia(c.env, now));
		const teens = await step('teens', () => expireRequests(c.env, now));
		const adults = await step('adults', async () => ({
			turned18: await promoteAdults(c.env, undefined, now)
		}));
		const wiped = await step('wipe', () => wipeDueAccounts(c.env, now));
		const reminded = await step('reminders', () => remindInactive(c.env, now));
		const body = {
			deleted: res.map((x) => x.meta.changes ?? 0),
			...cooloffsEnded,
			...teens,
			...adults,
			...wiped,
			...reminded,
			...dms,
			...dmMedia,
			failed
		};
		return c.json(body, failed.length ? 500 : 200);
	});

	// Every 15 minutes: pack one block of 90-day-old chat messages (docs/last-minute-add-ons.md),
	// and delete up to 20 queued image files from storage (media/release.ts).
	r.post('/jobs/dm-compact', async (c) =>
		c.json({ ...(await compactDms(c.env)), ...(await drainMediaTrash(c.env)) })
	);

	// Every 15 minutes: repeat legal alerts nobody has acknowledged (emergency runbook step 1).
	r.post('/jobs/grievance-escalate', async (c) => {
		return c.json(await escalateGrievances(c.env));
	});

	// Copies banned accounts and fingerprints from D1 to the one KV key the ban list lives in.
	r.post('/jobs/moderation-recheck', async (c) => {
		const [backlog, bans, cooloffsEnded] = await Promise.all([
			clearBacklog(c.env),
			expireTrackA(c.env),
			endExpiredCooloffs(c.env.DB)
		]);
		return c.json({ backlog, bans, cooloffsEnded });
	});

	r.post('/jobs/ban-sync', async (c) => {
		await expireTrackA(c.env);
		const [users, prints] = await c.env.DB.batch([
			c.env.DB.prepare("SELECT id FROM users WHERE status = 'banned'"),
			c.env.DB.prepare('SELECT hmac FROM ban_fingerprints')
		]);
		const list = {
			users: (users!.results as { id: string }[]).map((u) => u.id),
			fingerprints: (prints!.results as { hmac: string }[]).map((p) => p.hmac),
			syncedAt: Date.now()
		};
		await c.env.BANS.put('ban_list', JSON.stringify(list));
		await dailyCount(c.env, 'kv_writes').run();
		return c.json({ users: list.users.length, fingerprints: list.fingerprints.length });
	});

	return r;
}
