// Ship Friday (Key user flow 7, all times IST). Entries open Friday 00:00 and close Sunday
// 23:59. A Builder (or a Builder teen) who gave SHIP_FRIDAY_HELPFUL helpful reviews that week
// enters automatically with the first build they post in the window, one build each. On Monday
// GitHub Actions calls the scoring job: build score with votes from accounts under 7 days old
// removed, top 5 get a Mark, karma and a notification.
import type { Db } from '../db.ts';
import type { SessionUser } from '../auth/session.ts';
import { ulid } from '../../shared/ulid.ts';
import type { BuildCardData, BuildStatus } from '../../shared/view-types.ts';
import { bayesRating } from '../../shared/build-score.ts';
import {
	SHIP_FRIDAY_HELPFUL,
	SHIP_FRIDAY_KARMA,
	SHIP_FRIDAY_MIN_VOTER_AGE_MS,
	SHIP_FRIDAY_TOP
} from '../../shared/progression.ts';
import { masksSwears, type Actor } from '../permissions.ts';
import { maskText } from './swears.ts';
import { siteRatings, refreshProgress } from './builds.ts';
import { notify } from '../notify/notify.ts';

const IST_MS = 330 * 60_000;
const DAY_MS = 86_400_000;

/** ISO week label in IST, e.g. 2026-W50. */
export function istWeek(now: number): string {
	const d = new Date(now + IST_MS);
	const day = (d.getUTCDay() + 6) % 7; // Monday = 0
	const thursday = new Date(
		Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day + 3)
	);
	const yearStart = Date.UTC(thursday.getUTCFullYear(), 0, 1);
	const week = Math.floor((thursday.getTime() - yearStart) / (7 * DAY_MS)) + 1;
	return `${thursday.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/** Monday 00:00 IST of the week containing `now`, as a UTC timestamp. */
export function istWeekStart(now: number): number {
	const d = new Date(now + IST_MS);
	const day = (d.getUTCDay() + 6) % 7;
	return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day) - IST_MS;
}

/** Friday 00:00 to Sunday 23:59:59 IST. */
export function entriesOpen(now: number): boolean {
	const day = (new Date(now + IST_MS).getUTCDay() + 6) % 7;
	return day >= 4;
}

export function weekBounds(week: string): { start: number; end: number } | null {
	const m = /^(\d{4})-W(\d{2})$/.exec(week);
	if (!m) return null;
	const year = Number(m[1]);
	const w = Number(m[2]);
	if (w < 1 || w > 53) return null;
	// Monday of ISO week 1 is the Monday on or before 4 January.
	const jan4 = Date.UTC(year, 0, 4);
	const jan4Day = (new Date(jan4).getUTCDay() + 6) % 7;
	const start = jan4 - jan4Day * DAY_MS + (w - 1) * 7 * DAY_MS - IST_MS;
	return { start, end: start + 7 * DAY_MS };
}

export async function helpfulThisWeek(env: Env, userId: string, now: number): Promise<number> {
	const row = await env.DB.prepare(
		`SELECT COUNT(*) AS n FROM feedback INDEXED BY feedback_reviewer_helpful
		  WHERE reviewer_id = ? AND helpful_at >= ? AND is_full = 1`
	)
		.bind(userId, istWeekStart(now))
		.first<{ n: number }>();
	return row?.n ?? 0;
}

/** Called when a build goes live. Silent when the member isn't eligible. */
export async function enterShipFriday(env: Env, me: Actor, buildId: string, now = Date.now()) {
	if (!entriesOpen(now)) return false;
	const eligible = me.isBuilder || me.role === 'admin' || me.isCommunityMod;
	if (!eligible) return false;
	const mature = await env.DB.prepare('SELECT is_mature FROM posts WHERE id = ?')
		.bind(buildId)
		.first<{ is_mature: number }>();
	if (!mature || mature.is_mature) return false;
	if ((await helpfulThisWeek(env, me.id, now)) < SHIP_FRIDAY_HELPFUL) return false;
	const res = await env.DB.prepare(
		'INSERT OR IGNORE INTO ship_friday (week, build_id, user_id, created_at) VALUES (?, ?, ?, ?)'
	)
		.bind(istWeek(now), buildId, me.id, now)
		.run();
	return (res.meta.changes ?? 0) > 0;
}

/** Scoring job for a closed week (idempotent: re-running recomputes the same ranks). */
export async function scoreWeek(env: Env, week: string, now = Date.now()) {
	const bounds = weekBounds(week);
	if (!bounds) throw new Error('bad week');
	if (now < bounds.end) return { week, scored: 0, closed: false };
	// Only votes and ratings given before the week closed count, so a late run (or a re-run)
	// ranks the same. Mature builds aren't part of Ship Friday.
	const entries = await env.DB.prepare(
		`SELECT s.build_id, s.user_id, p.slug, b.name, p.status,
		        coalesce(r.sum4, 0) AS rating_sum4, coalesce(r.n, 0) AS rating_count
		   FROM ship_friday s JOIN builds b ON b.post_id = s.build_id JOIN posts p ON p.id = s.build_id
		   LEFT JOIN (
		     SELECT f.build_id, sum(f.idea + f.design + f.execution + f.usefulness) AS sum4, count(*) AS n
		       FROM feedback f INDEXED BY feedback_build_created
		      WHERE f.build_id IN (SELECT build_id FROM ship_friday WHERE week = ?1) AND f.created_at < ?2
		      GROUP BY f.build_id
		   ) r ON r.build_id = s.build_id
		  WHERE s.week = ?1 AND p.is_mature = 0`
	)
		.bind(week, bounds.end)
		.all<{
			build_id: string;
			user_id: string;
			rating_sum4: number;
			rating_count: number;
			slug: string;
			name: string;
			status: string;
		}>();
	const live = entries.results.filter((e) => e.status === 'live');
	const site = await siteRatings(env);
	const scored: { e: (typeof live)[number]; score: number }[] = [];
	for (const e of live) {
		// Weighted upvotes from voters whose account was 7+ days old when they voted.
		const v = await env.DB.prepare(
			`SELECT COALESCE(SUM(v.value * v.weight), 0) AS w FROM votes v INDEXED BY votes_target
			   JOIN users u ON u.id = v.user_id
			  WHERE v.target_type = 'post' AND v.target_id = ? AND v.user_id != ? AND v.created_at - u.created_at >= ?
			    AND v.created_at < ?`
		)
			.bind(e.build_id, e.user_id, SHIP_FRIDAY_MIN_VOTER_AGE_MS, bounds.end)
			.first<{ w: number }>();
		const score =
			Math.log2(1 + Math.max(0, v?.w ?? 0)) +
			bayesRating({ sum4: e.rating_sum4, n: e.rating_count }, site);
		scored.push({ e, score });
	}
	scored.sort((a, b) => b.score - a.score || a.e.build_id.localeCompare(b.e.build_id));
	const already = await env.DB.prepare(
		'SELECT build_id FROM ship_friday WHERE week = ? AND rank IS NOT NULL'
	)
		.bind(week)
		.all<{ build_id: string }>();
	const firstRun = already.results.length === 0;
	const statements: D1PreparedStatement[] = scored.map((s, i) =>
		env.DB.prepare(
			'UPDATE ship_friday SET final_score = ?, rank = ? WHERE week = ? AND build_id = ?'
		).bind(Math.round(s.score * 1000) / 1000, i + 1, week, s.e.build_id)
	);
	const top = scored.slice(0, SHIP_FRIDAY_TOP);
	if (firstRun) {
		for (const s of top) {
			statements.push(
				env.DB.prepare(
					"INSERT OR IGNORE INTO marks (user_id, mark, earned_at) VALUES (?, 'ship_friday_top5', ?)"
				).bind(s.e.user_id, now),
				env.DB.prepare('UPDATE users SET karma = karma + ? WHERE id = ?').bind(
					SHIP_FRIDAY_KARMA,
					s.e.user_id
				),
				env.DB.prepare(
					"INSERT INTO karma_events (id, user_id, delta, reason, source, created_at) VALUES (?, ?, ?, 'ship_friday_top5', ?, ?)"
				).bind(
					ulid(now),
					s.e.user_id,
					SHIP_FRIDAY_KARMA,
					`ship_friday:${week}:${s.e.build_id}`,
					now
				)
			);
		}
	}
	if (statements.length) await env.DB.batch(statements);
	if (firstRun) {
		for (const [i, s] of scored.entries()) {
			await notify(env, {
				userId: s.e.user_id,
				type: 'ship_friday',
				target: `post:${s.e.build_id}`,
				text:
					i < SHIP_FRIDAY_TOP
						? `${s.e.name} placed #${i + 1} in Ship Friday`
						: `Ship Friday results are in for ${s.e.name}`,
				url: `/ship-friday/${week}`
			}).catch(() => {});
			if (i < SHIP_FRIDAY_TOP) await refreshProgress(env, s.e.user_id, now);
		}
	}
	return { week, scored: scored.length, closed: true };
}

export type ShipFridayResult = {
	rank: number | null;
	finalScore: number | null;
	build: BuildCardData;
};

export async function loadWeek(db: Db, me: SessionUser | null, week: string, limit = 50) {
	const rows = await db.all<{
		rank: number | null;
		final_score: number | null;
		build_id: string;
		slug: string;
		name: string;
		one_liner: string;
		build_status: BuildStatus;
		stack: string;
		feedback_count: number;
		score: number;
		handle: string;
		display_name: string;
	}>(
		`SELECT s.rank, s.final_score, s.build_id, p.slug, b.name, b.one_liner, b.build_status, b.stack,
		        b.feedback_count, p.score, u.handle, u.display_name
		   FROM ship_friday s INDEXED BY ship_friday_week_rank
		   JOIN posts p ON p.id = s.build_id JOIN builds b ON b.post_id = s.build_id JOIN users u ON u.id = s.user_id
		  WHERE s.week = ? AND p.status = 'live' AND p.is_mature = 0 AND p.community_hidden = 0
		    AND u.status != 'banned'
		    AND (p.community_id IS NULL OR NOT EXISTS (SELECT 1 FROM communities c
		         WHERE c.id = p.community_id AND c.visibility = 'private'))
		  ORDER BY s.rank IS NULL, s.rank, s.created_at LIMIT ?`,
		week,
		limit
	);
	const mask = masksSwears(me);
	const m = (s: string) => (mask ? maskText(s) : s);
	return rows.map((r): ShipFridayResult => ({
		rank: r.rank,
		finalScore: r.final_score,
		build: {
			id: r.build_id,
			url: `/b/${r.build_id}/${r.slug}`,
			name: m(r.name),
			oneLiner: m(r.one_liner),
			status: r.build_status,
			cover: null,
			builder: { handle: r.handle, name: r.display_name },
			stack: parseStack(r.stack),
			score: Math.round(r.score),
			feedbackCount: r.feedback_count
		}
	}));
}

function parseStack(raw: string): string[] {
	try {
		const v: unknown = JSON.parse(raw);
		return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
	} catch {
		return [];
	}
}

/** The most recent week that has results, for the landing page and the results index. */
export async function latestScoredWeek(db: Db): Promise<string | null> {
	const row = await db.first<{ week: string }>(
		'SELECT week FROM ship_friday INDEXED BY ship_friday_week_rank WHERE rank = 1 ORDER BY week DESC LIMIT 1'
	);
	return row?.week ?? null;
}

/** Past weeks with results, newest first. */
export async function pastWeeks(db: Db, limit = 12): Promise<string[]> {
	const rows = await db.all<{ week: string }>(
		'SELECT week FROM ship_friday INDEXED BY ship_friday_week_rank WHERE rank = 1 ORDER BY week DESC LIMIT ?',
		limit
	);
	return rows.map((r) => r.week);
}

/** "2026-W50" → "8–14 Dec 2026" (Monday to Sunday, IST). */
export function weekLabel(week: string): string {
	const b = weekBounds(week);
	if (!b) return week;
	const IST = IST_MS;
	const f = (t: number, year: boolean) =>
		new Date(t + IST).toLocaleDateString('en-IN', {
			day: 'numeric',
			month: 'short',
			...(year ? { year: 'numeric' } : {}),
			timeZone: 'UTC'
		});
	return `${f(b.start, false)} – ${f(b.end - DAY_MS, true)}`;
}
