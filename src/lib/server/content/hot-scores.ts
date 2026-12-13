// Hourly Top-score recompute (build-spec › Home feed › Top), run by cleed-cron through
// /api/jobs/hot-scores. Walks live posts from the last 30 days in pages of 200 (keyset on
// created_at, id), with counted vote weights (self-votes and votes from accounts under 24 hours
// old excluded), and writes back only the scores that changed.
import { hotScore } from '../../shared/hot.ts';

const PAGE = 200;
const MAX_PAGES = 10;

type Row = {
	id: string;
	created_at: number;
	comment_count: number;
	hot_score: number;
	w: number;
	votes: number;
	reports: number;
};

export async function recomputeHotScores(env: { DB: D1Database }, now = Date.now()) {
	const since = now - 30 * 86_400_000;
	let after = { at: since, id: '' };
	let checked = 0;
	let updated = 0;
	for (let page = 0; page < MAX_PAGES; page++) {
		const { results } = await env.DB.prepare(
			`SELECT p.id, p.created_at, p.comment_count, p.hot_score,
			   COALESCE((SELECT SUM(CASE WHEN v.user_id <> p.author_id AND v.created_at - u.created_at >= 86400000
			                             THEN v.value * v.weight ELSE 0 END)
			             FROM votes v JOIN users u ON u.id = v.user_id
			             WHERE v.target_type = 'post' AND v.target_id = p.id), 0) AS w,
			   (SELECT COUNT(*) FROM votes v WHERE v.target_type = 'post' AND v.target_id = p.id) AS votes,
			   (SELECT COUNT(*) FROM reports r WHERE r.target = 'post:' || p.id AND r.status = 'open') AS reports
			 FROM posts p
			 WHERE p.status = 'live' AND (p.created_at > ?1 OR (p.created_at = ?1 AND p.id > ?2))
			 ORDER BY p.created_at, p.id LIMIT ${PAGE}`
		)
			.bind(after.at, after.id)
			.all<Row>();
		const changes: D1PreparedStatement[] = [];
		for (const r of results) {
			const score =
				Math.round(
					hotScore(
						{
							weightSum: r.w,
							createdAt: r.created_at,
							comments: r.comment_count,
							votes: r.votes,
							openReports: r.reports
						},
						now
					) * 1e6
				) / 1e6;
			if (score !== r.hot_score)
				changes.push(
					env.DB.prepare('UPDATE posts SET hot_score = ? WHERE id = ?').bind(score, r.id)
				);
		}
		if (changes.length) await env.DB.batch(changes);
		checked += results.length;
		updated += changes.length;
		const last = results.at(-1);
		if (!last || results.length < PAGE) break;
		after = { at: last.created_at, id: last.id };
	}
	return { checked, updated };
}
