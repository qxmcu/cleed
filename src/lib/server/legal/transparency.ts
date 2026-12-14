// The monthly transparency report (build-spec › All policy pages: actions taken, AI flags
// overturned, takedown and government requests received and acted on). Counts only, no
// usernames or content. Built from the moderation log and the grievances table for the last
// three calendar months (UTC) and cached for a day, so the scan runs about once a day.
import { PUBLIC_DECISIONS_SQL } from '../../shared/policy.ts';

const CACHE_KEY = 'https://cache.cleed.internal/transparency/v2';
const DAY_S = 86_400;

export type MonthReport = {
	month: string;
	actions: Record<string, number>;
	aiFlagged: number;
	aiOverturned: number;
	appealsOverturned: number;
	aiLabelAppeals: number;
	aiLabelsOverturned: number;
	grievances: { kind: string; received: number; resolved: number }[];
};

function monthStarts(now: number, count: number) {
	const d = new Date(now);
	const list: { month: string; from: number; to: number }[] = [];
	for (let i = 0; i < count; i++) {
		const from = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1);
		const to = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i + 1, 1);
		list.push({ month: new Date(from).toISOString().slice(0, 7), from, to });
	}
	return list;
}

async function build(env: Env, now: number): Promise<MonthReport[]> {
	const months = monthStarts(now, 3);
	const from = months[months.length - 1]!.from;
	const [actions, grievances] = await env.DB.batch([
		env.DB.prepare(
			`SELECT strftime('%Y-%m', created_at / 1000, 'unixepoch') AS month, action,
			        COUNT(*) AS n, SUM(ai_flagged) AS ai, SUM(ai_flagged AND appeal_status = 'overturned') AS ai_over,
			        SUM(appeal_status = 'overturned') AS over
			   FROM moderation_actions INDEXED BY moderation_actions_created
			  WHERE created_at >= ? AND target NOT LIKE 'grievance:%' AND (
			        (actor_id IS NOT NULL AND action IN (${PUBLIC_DECISIONS_SQL})) OR (actor_id IS NULL AND action = 'ai_label'))
			  GROUP BY month, action`
		).bind(from),
		env.DB.prepare(
			`SELECT strftime('%Y-%m', received_at / 1000, 'unixepoch') AS month, type,
			        COUNT(*) AS n, SUM(resolved_at IS NOT NULL) AS resolved
			   FROM grievances INDEXED BY grievances_received WHERE received_at >= ? GROUP BY month, type`
		).bind(from)
	]);
	type A = { month: string; action: string; n: number; ai: number; ai_over: number; over: number };
	type G = { month: string; type: string; n: number; resolved: number };
	return months.map(({ month }) => {
		const all = (actions!.results as A[]).filter((x) => x.month === month);
		// AI-label rows are appeals against an AI label; they get their own lines.
		const labels = all.find((x) => x.action === 'ai_label');
		const a = all.filter((x) => x.action !== 'ai_label');
		return {
			month,
			actions: Object.fromEntries(a.map((x) => [x.action, x.n])),
			aiLabelAppeals: labels?.n ?? 0,
			aiLabelsOverturned: labels?.over ?? 0,
			aiFlagged: a.reduce((s, x) => s + (x.ai ?? 0), 0),
			aiOverturned: a.reduce((s, x) => s + (x.ai_over ?? 0), 0),
			appealsOverturned: a.reduce((s, x) => s + (x.over ?? 0), 0),
			grievances: (grievances!.results as G[])
				.filter((x) => x.month === month)
				.map((x) => ({ kind: x.type, received: x.n, resolved: x.resolved ?? 0 }))
		};
	});
}

export async function transparencyReport(env: Env, now = Date.now()): Promise<MonthReport[]> {
	const cache = (globalThis as { caches?: { default?: Cache } }).caches?.default;
	if (cache) {
		const hit = await cache.match(CACHE_KEY);
		if (hit) return hit.json();
	}
	const report = await build(env, now);
	if (cache)
		await cache.put(
			CACHE_KEY,
			new Response(JSON.stringify(report), {
				headers: { 'content-type': 'application/json', 'cache-control': `max-age=${DAY_S}` }
			})
		);
	return report;
}
