// Top-4 badges on Discover builds (build-spec › Discover builds). The hourly discover-top job
// (cleed-cron) looks at the top 4 of two boards, This week (IST) and All time, ranked exactly as
// the page ranks them, by upvotes. A listing that keeps a top-4 spot for 24 hours earns that
// board's README badge for good, and its builder is told once. Holding is sampled hourly, so a
// spot gained and lost between two runs doesn't count. Each run reads a few dozen rows.
import { notify } from '../notify/notify.ts';
import {
	boardLabel,
	DISCOVER_TOP,
	DISCOVER_TOP_HOLD_MS,
	DISCOVER_TOP_MIN_UPVOTES,
	periodStart,
	weekBoard,
	weekBoardStart
} from '../../shared/discover.ts';

const WEEK_MS = 7 * 24 * 3_600_000;

type Leader = { post_id: string; author_id: string; name: string };

/** The current top of a board: live, not taken down, with enough upvotes. */
async function leaders(env: Env, since: number): Promise<Leader[]> {
	const { results } = await env.DB.prepare(
		`SELECT d.post_id, d.author_id, b.name
		   FROM discover_listings d INDEXED BY ${since ? 'discover_listed' : 'discover_top'}
		   JOIN posts p ON p.id = d.post_id
		   JOIN builds b ON b.post_id = d.post_id
		  WHERE d.removed = 0 AND d.listed_at >= ? AND p.status = 'live' AND d.upvotes >= ?
		  ORDER BY d.upvotes DESC, d.listed_at DESC, d.post_id DESC
		  LIMIT ?`
	)
		.bind(since, DISCOVER_TOP_MIN_UPVOTES, DISCOVER_TOP)
		.all<Leader>();
	return results;
}

async function award(env: Env, postId: string, board: string, now: number) {
	const row = await env.DB.prepare(
		`INSERT INTO discover_badges (post_id, board, earned_at) VALUES (?, ?, ?)
		 ON CONFLICT DO NOTHING RETURNING post_id`
	)
		.bind(postId, board, now)
		.first();
	return !!row;
}

async function tell(
	env: Env,
	leader: Pick<Leader, 'post_id' | 'author_id' | 'name'>,
	board: string,
	now: number
) {
	const where =
		board === 'all'
			? 'of all time'
			: `for the week of ${boardLabel(board)?.replace('Week of ', '')}`;
	await notify(
		env,
		{
			userId: leader.author_id,
			type: 'discover_top',
			target: `post:${leader.post_id}`,
			text: `${leader.name} held a top ${DISCOVER_TOP} spot on Discover builds ${where}. Its badge is ready.`,
			url: `/discover/new?build=${leader.post_id}`
		},
		now
	).catch(() => {});
}

export async function refreshDiscoverTop(env: Env, now = Date.now()) {
	const week = weekBoard(now);
	const boards: [string, number][] = [
		['all', 0],
		[week, periodStart('week', now)]
	];
	let awarded = 0;

	// Week boards that have ended: a holder who reached 24 hours before the end (and was missed
	// by a skipped run) still earns the badge; then the board is cleared.
	const { results: old } = await env.DB.prepare(
		"SELECT h.board, h.post_id, h.since, d.author_id, b.name FROM discover_top_holders h JOIN discover_listings d ON d.post_id = h.post_id JOIN builds b ON b.post_id = h.post_id WHERE h.board NOT IN ('all', ?)"
	)
		.bind(week)
		.all<{ board: string; post_id: string; since: number; author_id: string; name: string }>();
	for (const h of old) {
		const end = (weekBoardStart(h.board) ?? h.since) + WEEK_MS;
		if (end - h.since >= DISCOVER_TOP_HOLD_MS && (await award(env, h.post_id, h.board, now))) {
			awarded++;
			await tell(env, h, h.board, now);
		}
	}
	if (old.length)
		await env.DB.prepare("DELETE FROM discover_top_holders WHERE board NOT IN ('all', ?)")
			.bind(week)
			.run();

	for (const [board, since] of boards) {
		const [top, { results: held }] = await Promise.all([
			leaders(env, since),
			env.DB.prepare('SELECT post_id, since FROM discover_top_holders WHERE board = ?')
				.bind(board)
				.all<{ post_id: string; since: number }>()
		]);
		const heldSince = new Map(held.map((h) => [h.post_id, h.since]));
		const topIds = new Set(top.map((t) => t.post_id));
		const statements: D1PreparedStatement[] = [];
		for (const h of held)
			if (!topIds.has(h.post_id))
				statements.push(
					env.DB.prepare('DELETE FROM discover_top_holders WHERE board = ? AND post_id = ?').bind(
						board,
						h.post_id
					)
				);
		for (const t of top)
			if (!heldSince.has(t.post_id))
				statements.push(
					env.DB.prepare(
						'INSERT INTO discover_top_holders (board, post_id, since) VALUES (?, ?, ?)'
					).bind(board, t.post_id, now)
				);
		if (statements.length) await env.DB.batch(statements);
		for (const t of top) {
			const start = heldSince.get(t.post_id);
			if (start === undefined || now - start < DISCOVER_TOP_HOLD_MS) continue;
			if (await award(env, t.post_id, board, now)) {
				awarded++;
				await tell(env, t, board, now);
			}
		}
	}
	return { week, awarded };
}

/** The listing a badge belongs to, if that badge was earned and the listing is still up. */
export async function earnedBadge(env: Env, postId: string, board: string) {
	const row = await env.DB.prepare(
		`SELECT 1 AS ok FROM discover_badges g JOIN discover_listings d ON d.post_id = g.post_id
		  JOIN posts p ON p.id = g.post_id
		  WHERE g.post_id = ? AND g.board = ? AND d.removed = 0 AND p.status = 'live'`
	)
		.bind(postId, board)
		.first<{ ok: number }>();
	return !!row;
}
