// Live content for the signed-out landing page. Every block here is real: when there isn't
// enough of it, the block returns null and the landing shows its illustration or hides the
// section. Nothing is seeded or made up.
import type { Db } from '../db.ts';
import { maskText } from './swears.ts';
import { masksSwears } from '../permissions.ts';
import { istWeek, loadWeek } from './ship-friday.ts';
import { postUrl } from './posts.ts';

/** Sections that show live content need at least this many real items. */
export const LANDING_MIN_ITEMS = 3;
/** Recent builds and devlogs looked at for "Built on Cleed" (keeps rows read small). */
const SHOWCASE_WINDOW = 200;

export type LandingShipFridayEntry = {
	position: number;
	rank: number | null;
	name: string;
	url: string;
	builder: string;
};

export type ShowcaseItem = {
	id: string;
	type: 'build' | 'devlog';
	title: string;
	blurb: string;
	url: string;
	author: { handle: string; name: string };
	feedback: number;
	upvotes: number;
};

/** This week's Ship Friday entries, or null when fewer than three real ones exist. */
export async function landingShipFriday(
	db: Db,
	now = Date.now()
): Promise<{ week: string; entries: LandingShipFridayEntry[] } | null> {
	const week = istWeek(now);
	const rows = await loadWeek(db, null, week, LANDING_MIN_ITEMS);
	if (rows.length < LANDING_MIN_ITEMS) return null;
	return {
		week,
		entries: rows.map((r, i) => ({
			position: i + 1,
			rank: r.rank,
			name: r.build.name,
			url: r.build.url,
			builder: r.build.builder.handle
		}))
	};
}

type ShowcaseRow = {
	id: string;
	type: 'build' | 'devlog';
	title: string | null;
	slug: string;
	comment_count: number;
	score: number;
	featured_at: number | null;
	name: string | null;
	one_liner: string | null;
	feedback_count: number | null;
	handle: string;
	display_name: string;
};

// Public, adult, live, listed posts in no private community, by members in good standing.
const VISIBLE = `p.status = 'live' AND p.is_mature = 0 AND p.community_hidden = 0 AND p.listed = 1
	AND u.status = 'active' AND u.age_band = '18+'
	AND (p.community_id IS NULL OR NOT EXISTS (SELECT 1 FROM communities c
	     WHERE c.id = p.community_id AND c.visibility = 'private'))`;
const COLUMNS = `p.id, p.type, p.title, p.slug, p.comment_count, p.score, p.featured_at,
	b.name, b.one_liner, b.feedback_count, u.handle, u.display_name`;

/**
 * Up to three builds or devlogs for "Built on Cleed": ones an admin featured first, then recent
 * ones with at least one piece of feedback (a review on a build, a comment on a devlog) or three
 * upvotes. Untitled posts never qualify. Null when fewer than three qualify.
 */
export async function landingShowcase(db: Db): Promise<ShowcaseItem[] | null> {
	const [featured, earned] = await Promise.all([
		db.all<ShowcaseRow>(
			`SELECT ${COLUMNS}
			   FROM posts p INDEXED BY posts_featured
			   JOIN users u ON u.id = p.author_id LEFT JOIN builds b ON b.post_id = p.id
			  WHERE p.featured_at IS NOT NULL AND p.type IN ('build', 'devlog') AND ${VISIBLE}
			  ORDER BY p.featured_at DESC LIMIT ${LANDING_MIN_ITEMS}`
		),
		db.all<ShowcaseRow>(
			`SELECT ${COLUMNS}
			   FROM (SELECT * FROM posts INDEXED BY posts_type_status_activity
			          WHERE type IN ('build', 'devlog') AND status = 'live'
			          ORDER BY last_activity_at DESC LIMIT ${SHOWCASE_WINDOW}) p
			   JOIN users u ON u.id = p.author_id LEFT JOIN builds b ON b.post_id = p.id
			  WHERE ${VISIBLE}
			    AND (p.score >= 3 OR (p.type = 'build' AND b.feedback_count >= 1)
			         OR (p.type = 'devlog' AND p.comment_count >= 1))
			  ORDER BY p.last_activity_at DESC LIMIT ${LANDING_MIN_ITEMS * 2}`
		)
	]);
	const mask = masksSwears(null);
	const m = (s: string) => (mask ? maskText(s) : s);
	const seen = new Set<string>();
	const items: ShowcaseItem[] = [];
	for (const r of [...featured, ...earned]) {
		if (seen.has(r.id) || items.length >= LANDING_MIN_ITEMS) continue;
		const title = (r.type === 'build' ? (r.name ?? r.title) : r.title)?.trim();
		if (!title) continue;
		seen.add(r.id);
		// Builds carry their one-liner; a devlog shows its title only (its body is Markdown).
		const blurb = r.type === 'build' ? (r.one_liner ?? '') : '';
		items.push({
			id: r.id,
			type: r.type,
			title: m(title),
			blurb: m(blurb.trim()),
			url: postUrl(r),
			author: { handle: r.handle, name: r.display_name },
			feedback: r.type === 'build' ? (r.feedback_count ?? 0) : r.comment_count,
			upvotes: Math.max(0, Math.round(r.score))
		});
	}
	return items.length >= LANDING_MIN_ITEMS ? items : null;
}

/** Feature (or stop featuring) a build or devlog on the landing page. Admins only (caller checks). */
export async function setFeatured(db: Db, postId: string, on: boolean, now = Date.now()) {
	const post = await db.first<{ type: string }>('SELECT type FROM posts WHERE id = ?', postId);
	if (!post) return null;
	if (post.type !== 'build' && post.type !== 'devlog') return 'wrong_type' as const;
	await db.run('UPDATE posts SET featured_at = ? WHERE id = ?', on ? now : null, postId);
	return 'ok' as const;
}
