// Hourly Top-score recompute, run by .github/workflows/hot-scores.yml.
// Reads posts from the last 30 days with their counted vote weights (self-votes and votes from
// accounts under 24 hours old excluded), computes the score in Node, and writes it back.
// Usage: node scripts/hot-scores.ts [--local]
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { hotScore } from '../src/lib/shared/hot.ts';

const where = process.argv.includes('--local') ? '--local' : '--remote';
const since = Date.now() - 30 * 86_400_000;
const sql = `SELECT p.id, p.created_at, p.comment_count, p.hot_score,
  COALESCE((SELECT SUM(CASE WHEN v.user_id <> p.author_id AND v.created_at - u.created_at >= 86400000 THEN v.value * v.weight ELSE 0 END)
            FROM votes v JOIN users u ON u.id = v.user_id WHERE v.target_type = 'post' AND v.target_id = p.id), 0) AS w,
  (SELECT COUNT(*) FROM votes v WHERE v.target_type = 'post' AND v.target_id = p.id) AS votes,
  (SELECT COUNT(*) FROM reports r WHERE r.target = 'post:' || p.id AND r.status = 'open') AS reports
FROM posts p WHERE p.status = 'live' AND p.created_at > ${since}`;

const run = (args: string[]) =>
	execFileSync('pnpm', ['exec', 'wrangler', 'd1', 'execute', 'cleed-db', where, ...args], {
		encoding: 'utf8',
		maxBuffer: 64 * 1024 * 1024
	});
const out = JSON.parse(run(['--json', '--command', sql])) as {
	results: {
		id: string;
		created_at: number;
		comment_count: number;
		hot_score: number;
		w: number;
		votes: number;
		reports: number;
	}[];
}[];
const rows = out[0]?.results ?? [];
const now = Date.now();
const updates: string[] = [];
for (const r of rows) {
	const score = hotScore(
		{
			weightSum: r.w,
			createdAt: r.created_at,
			comments: r.comment_count,
			votes: r.votes,
			openReports: r.reports
		},
		now
	);
	const rounded = Math.round(score * 1e6) / 1e6;
	if (rounded !== r.hot_score && /^[0-9A-Z]{26}$/.test(r.id))
		updates.push(`UPDATE posts SET hot_score = ${rounded} WHERE id = '${r.id}';`);
}
if (!updates.length) {
	console.log(`hot_score: ${rows.length} posts checked, none changed`);
	process.exit(0);
}
const file = join(mkdtempSync(join(tmpdir(), 'hot-')), 'hot.sql');
writeFileSync(file, updates.join('\n'));
run(['--file', file]);
console.log(`hot_score: ${rows.length} posts checked, ${updates.length} updated`);
