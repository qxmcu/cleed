// Search over the FTS5 tables (posts_fts, builds_fts, users_fts): build-spec › Search.
// Tabs: Top (best matches of each kind) · Posts · Builds · People. Type tabs page newest first
// by keyset on the FTS rowid; Top ranks with bm25. Removed, held and deleted content, banned or
// deleting accounts, (for teens and signed-out visitors) Mature posts, and the viewer's blocked
// people and communities are left out.
import type { SessionUser } from '../auth/session.ts';
import type { Db } from '../db.ts';
import { canSeeMature, masksSwears } from '../permissions.ts';
import { maskText } from './swears.ts';

export const SEARCH_TYPES = ['top', 'posts', 'builds', 'people'] as const;
export type SearchType = (typeof SEARCH_TYPES)[number];
const PAGE = 25;
const TOP_EACH = 5;

/** Turns free text into a safe FTS5 query: each word quoted, the last one a prefix match. */
export function ftsQuery(q: string): string | null {
	const words = q
		.normalize('NFKC')
		.replace(/["*^:(){}[\]]/g, ' ')
		.split(/\s+/)
		.map((w) => w.trim())
		.filter((w) => w.length > 0 && !/^(AND|OR|NOT|NEAR)$/i.test(w))
		.slice(0, 8);
	if (!words.length) return null;
	return words.map((w, i) => `"${w}"${i === words.length - 1 ? '*' : ''}`).join(' ');
}

export type PostHit = {
	id: string;
	slug: string;
	title: string | null;
	snippet: string;
	type: string;
	flair: string;
	author: string;
	created_at: number;
	comments: number;
	seq: number;
};
export type BuildHit = {
	id: string;
	slug: string;
	name: string;
	one_liner: string | null;
	author: string;
	build_status: string;
	seq: number;
};
export type PersonHit = {
	id: string;
	handle: string;
	display_name: string;
	one_liner: string | null;
	is_builder: number;
	seq: number;
};

// For a signed-in viewer: people they blocked and communities they blocked stay out (2 params).
const NOT_BLOCKED = `AND NOT EXISTS (SELECT 1 FROM blocks bl WHERE bl.user_id = ? AND bl.blocked_id = p.author_id)
		AND (p.community_id IS NULL OR NOT EXISTS (SELECT 1 FROM community_blocks cb
		     WHERE cb.user_id = ? AND cb.community_id = p.community_id))`;
const PERSON_NOT_BLOCKED = `AND NOT EXISTS (SELECT 1 FROM blocks bl WHERE bl.user_id = ? AND bl.blocked_id = u.id)`;

function postSql(rank: boolean, mature: boolean, cursor: boolean, viewer = false) {
	return `SELECT p.id, p.slug, p.title, substr(p.body_masked, 1, 200) AS snippet, p.type, p.flair,
		u.handle AS author, p.created_at, p.comment_count AS comments, p.seq
		FROM posts_fts f JOIN posts p ON p.seq = f.rowid JOIN users u ON u.id = p.author_id
		WHERE posts_fts MATCH ? AND p.status = 'live' AND p.listed = 1 AND p.community_hidden = 0
		AND (p.community_id IS NULL OR NOT EXISTS (SELECT 1 FROM communities c
		     WHERE c.id = p.community_id AND c.visibility = 'private'))
		AND u.status IN ('active', 'cooloff') ${mature ? '' : 'AND p.is_mature = 0'}
		${viewer ? NOT_BLOCKED : ''}
		${cursor ? 'AND f.rowid < ?' : ''}
		ORDER BY ${rank ? 'f.rank' : 'f.rowid DESC'} LIMIT ?`;
}
function buildSql(rank: boolean, mature: boolean, cursor: boolean, viewer = false) {
	return `SELECT p.id, p.slug, b.name, b.one_liner, u.handle AS author, b.build_status, b.seq
		FROM builds_fts f JOIN builds b ON b.seq = f.rowid JOIN posts p ON p.id = b.post_id JOIN users u ON u.id = p.author_id
		WHERE builds_fts MATCH ? AND p.status = 'live' AND p.listed = 1 AND p.community_hidden = 0
		AND u.status IN ('active', 'cooloff') ${mature ? '' : 'AND p.is_mature = 0'}
		AND (p.community_id IS NULL OR NOT EXISTS (SELECT 1 FROM communities c
		     WHERE c.id = p.community_id AND c.visibility = 'private'))
		${viewer ? NOT_BLOCKED : ''}
		${cursor ? 'AND f.rowid < ?' : ''}
		ORDER BY ${rank ? 'f.rank' : 'f.rowid DESC'} LIMIT ?`;
}
function peopleSql(rank: boolean, cursor: boolean, viewer = false) {
	return `SELECT u.id, u.handle, u.display_name, u.one_liner, u.is_builder, u.seq
		FROM users_fts f JOIN users u ON u.seq = f.rowid
		WHERE users_fts MATCH ? AND u.status IN ('active', 'cooloff')
		${viewer ? PERSON_NOT_BLOCKED : ''}
		${cursor ? 'AND f.rowid < ?' : ''}
		ORDER BY ${rank ? 'f.rank' : 'f.rowid DESC'} LIMIT ?`;
}

export type SearchResult = {
	q: string;
	type: SearchType;
	posts: PostHit[];
	builds: BuildHit[];
	people: PersonHit[];
	cursor: string | null;
};

export async function search(
	db: Db,
	me: SessionUser | null,
	q: string,
	type: SearchType,
	cursorValue: string | null
): Promise<SearchResult> {
	const query = ftsQuery(q);
	const empty: SearchResult = { q, type, posts: [], builds: [], people: [], cursor: null };
	if (!query) return empty;
	const mature = canSeeMature(me);
	const viewer = !!me;
	const two = me ? [me.id, me.id] : [];
	const one = me ? [me.id] : [];
	if (type === 'top') {
		const [posts, builds, people] = await db.batchAll<PostHit & BuildHit & PersonHit>([
			{ sql: postSql(true, mature, false, viewer), params: [query, ...two, TOP_EACH] },
			{ sql: buildSql(true, mature, false, viewer), params: [query, ...two, TOP_EACH] },
			{ sql: peopleSql(true, false, viewer), params: [query, ...one, TOP_EACH] }
		]);
		return { ...empty, ...masked(me, { posts: posts!, builds: builds!, people: people! }) };
	}
	const cursor = cursorValue && /^\d{1,15}$/.test(cursorValue) ? Number(cursorValue) : null;
	const sql =
		type === 'posts'
			? postSql(false, mature, cursor !== null, viewer)
			: type === 'builds'
				? buildSql(false, mature, cursor !== null, viewer)
				: peopleSql(false, cursor !== null, viewer);
	const rows = await db.all<PostHit & BuildHit & PersonHit>(
		sql,
		query,
		...(type === 'people' ? one : two),
		...(cursor !== null ? [cursor] : []),
		PAGE + 1
	);
	const page = rows.slice(0, PAGE);
	return {
		...empty,
		...masked(me, { [type]: page }),
		cursor: rows.length > PAGE ? String(page.at(-1)!.seq) : null
	};
}

/** Swear masking (teens always, adults by preference) on the text search shows (M9). */
function masked(
	me: SessionUser | null,
	r: { posts?: PostHit[]; builds?: BuildHit[]; people?: PersonHit[] }
) {
	if (!masksSwears(me)) return r;
	const m = (s: string | null) => (s ? maskText(s) : s);
	return {
		...(r.posts && { posts: r.posts.map((p) => ({ ...p, title: m(p.title) })) }),
		...(r.builds && {
			builds: r.builds.map((b) => ({ ...b, name: m(b.name)!, one_liner: m(b.one_liner) }))
		}),
		...(r.people && {
			people: r.people.map((p) => ({
				...p,
				display_name: m(p.display_name)!,
				one_liner: m(p.one_liner)
			}))
		})
	};
}

/** Suggestions after 2 characters: people first, then builds. */
export async function suggest(db: Db, q: string, me: SessionUser | null = null) {
	if (q.trim().length < 2) return { people: [], builds: [] };
	const query = ftsQuery(q);
	if (!query) return { people: [], builds: [] };
	const [people, builds] = await db.batchAll<PersonHit & BuildHit>([
		{ sql: peopleSql(true, false), params: [query, 5] },
		{ sql: buildSql(true, canSeeMature(me), false), params: [query, 3] }
	]);
	const m = masksSwears(me) ? maskText : (s: string) => s;
	return {
		people: people!.map((p) => ({ handle: p.handle, name: m(p.display_name) })),
		builds: builds!.map((b) => ({ id: b.id, slug: b.slug, name: m(b.name) }))
	};
}
