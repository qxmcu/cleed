// Portfolio profile (build-spec › Portfolio profile): the header, featured builds, tabs
// (Builds · Posts · Career · Skills · Feedback · Marks), side blocks, and the member's own edits
// from /settings/profile and the Customise sheet.
import { ApiError, errors } from '../errors.ts';
import { handleProblem } from '../../shared/handle.ts';
import { handleAvailable } from '../onboarding.ts';
import { line, masking, type Masking } from './masking.ts';
import { postUrl } from './posts.ts';
import { craftLabel } from '../../shared/progression.ts';
import { MARKS } from '../../shared/catalog.ts';
import { Db } from '../db.ts';
import { visiblePostSql } from './visibility.ts';
import type { SessionUser } from '../auth/session.ts';
import type { BuildCardData, BuildStatus } from '../../shared/view-types.ts';
import { uploadsEnabled } from '../media/store.ts';
import { releaseMedia } from '../media/release.ts';

const fail = (code: string, message: string, status = 400) => new ApiError(status, code, message);

export const ACCENTS = ['terracotta', 'ochre', 'olive', 'dusty-blue', 'clay'] as const;
export const MOTIFS = ['leaf', 'spiral', 'sun', 'wave', 'comb', 'seed-pod'] as const;
export const SIDE_BLOCKS = ['shipping', 'feedback', 'stack', 'communities'] as const;
export const LINK_KINDS = [
	'website',
	'github',
	'x',
	'linkedin',
	'behance',
	'dribbble',
	'itchio',
	'youtube'
] as const;
export const OPEN_TO = ['collabs', 'work'] as const;
export const MAX_LINKS = 8;
export const HANDLE_CHANGE_MS = 30 * 86_400_000;
export const PROFILE_TABS = ['builds', 'posts', 'career', 'skills', 'feedback', 'marks'] as const;
export type ProfileTab = (typeof PROFILE_TABS)[number];
const PAGE = 25;

const text = (v: unknown, max: number, label: string): string | null => {
	if (v === null) return null;
	if (typeof v !== 'string') throw errors.badRequest();
	const t = v.trim();
	if ([...t].length > max) throw fail('too_long', `${label} must be ${max} characters or fewer.`);
	return t || null;
};

/** PATCH /me/profile: each field saves on its own ("Saved" tick per field). */
export async function saveProfile(env: Env, me: SessionUser, raw: unknown, now = Date.now()) {
	const r = (raw ?? {}) as Record<string, unknown>;
	const sets: string[] = [];
	const params: unknown[] = [];
	const statements: D1PreparedStatement[] = [];
	const set = (col: string, v: unknown) => {
		sets.push(`${col} = ?`);
		params.push(v);
	};
	if ('displayName' in r) {
		const n = text(r.displayName, 50, 'Name');
		if (!n) throw fail('display_name', 'Add your name.');
		set('display_name', n);
	}
	if ('oneLiner' in r) set('one_liner', text(r.oneLiner, 80, 'One-liner'));
	if ('bio' in r) set('bio', text(r.bio, 500, 'Bio'));
	if ('city' in r) set('city', text(r.city, 60, 'City'));
	if ('links' in r) {
		if (!Array.isArray(r.links) || r.links.length > MAX_LINKS)
			throw fail('links', `Up to ${MAX_LINKS} links.`);
		const links = r.links.map((l) => {
			const o = (l ?? {}) as { kind?: unknown; url?: unknown };
			if (!LINK_KINDS.includes(o.kind as never)) throw fail('links', 'Pick a link type.');
			try {
				const u = new URL(String(o.url));
				if (u.protocol !== 'https:') throw new Error();
				return { kind: o.kind as string, url: u.toString() };
			} catch {
				throw fail('links', 'Links must start with https://');
			}
		});
		set('links', JSON.stringify(links));
	}
	if ('openTo' in r) {
		if (!Array.isArray(r.openTo) || !r.openTo.every((o) => OPEN_TO.includes(o as never)))
			throw errors.badRequest();
		set('open_to', JSON.stringify([...new Set(r.openTo)]));
	}
	if ('accent' in r) {
		if (r.accent !== null && !ACCENTS.includes(r.accent as never)) throw errors.badRequest();
		set('accent', r.accent);
	}
	if ('motif' in r) {
		if (r.motif !== null && !MOTIFS.includes(r.motif as never)) throw errors.badRequest();
		set('motif', r.motif);
	}
	if ('hiddenBlocks' in r) {
		if (
			!Array.isArray(r.hiddenBlocks) ||
			!r.hiddenBlocks.every((b) => SIDE_BLOCKS.includes(b as never))
		)
			throw errors.badRequest();
		statements.push(
			env.DB.prepare(
				"UPDATE users SET prefs = json_set(prefs, '$.profile', json(?)) WHERE id = ?"
			).bind(JSON.stringify({ hiddenBlocks: r.hiddenBlocks }), me.id)
		);
	}
	if ('handle' in r) {
		const h = typeof r.handle === 'string' ? r.handle.trim().replace(/^@/, '') : '';
		if (h.toLowerCase() !== me.handle.toLowerCase() || h !== me.handle) {
			const problem = handleProblem(h);
			if (problem === 'format') throw fail('handle', 'Use 3–20 letters, numbers or underscores.');
			if (problem === 'reserved') throw fail('handle_taken', 'That handle is taken.', 409);
			const u = await env.DB.prepare('SELECT handle_changed_at FROM users WHERE id = ?')
				.bind(me.id)
				.first<{ handle_changed_at: number | null }>();
			if (u?.handle_changed_at && now - u.handle_changed_at < HANDLE_CHANGE_MS) {
				const days = Math.ceil((u.handle_changed_at + HANDLE_CHANGE_MS - now) / 86_400_000);
				throw fail('handle_cooldown', `You can change your handle again in ${days} days.`, 429);
			}
			const sameUser = h.toLowerCase() === me.handle.toLowerCase();
			if (!sameUser) {
				const owned = await env.DB.prepare(
					'SELECT 1 FROM handle_history WHERE old_handle = ? AND user_id = ?'
				)
					.bind(h, me.id)
					.first();
				// Reclaiming an old handle of your own still needs nobody else to have it now.
				const takenNow = owned
					? await env.DB.prepare('SELECT 1 FROM users WHERE handle = ? AND id != ?')
							.bind(h, me.id)
							.first()
					: null;
				if (takenNow || (!owned && !(await handleAvailable(new Db(env.DB), h, now))))
					throw fail('handle_taken', 'That handle is taken.', 409);
				// The old handle redirects here for 30 days, then becomes free.
				statements.push(
					env.DB.prepare(
						`INSERT INTO handle_history (old_handle, user_id, released_at) VALUES (?, ?, ?)
						 ON CONFLICT (old_handle) DO UPDATE SET user_id = excluded.user_id, released_at = excluded.released_at`
					).bind(me.handle, me.id, now),
					env.DB.prepare('DELETE FROM handle_history WHERE old_handle = ? AND user_id = ?').bind(
						h,
						me.id
					)
				);
			}
			set('handle', h);
			set('handle_changed_at', sameUser ? (u?.handle_changed_at ?? null) : now);
		}
	}
	let oldAvatar: string | null = null;
	if ('avatar' in r) {
		// A square picture the member uploaded (crop happens in the browser), or null for initials.
		let key: string | null = null;
		if (r.avatar !== null) {
			if (!uploadsEnabled(env)) throw fail('uploads_disabled', 'Photo uploads are off.', 503);
			if (typeof r.avatar !== 'string' || !/^[a-f0-9]{64}$/.test(r.avatar))
				throw errors.badRequest();
			const media = await env.DB.prepare(
				`SELECT r2_key, width, height FROM media
				  WHERE sha256 = ? AND scope = 'public'
				    AND EXISTS (SELECT 1 FROM media_uploads u WHERE u.sha256 = media.sha256 AND u.user_id = ?)`
			)
				.bind(r.avatar, me.id)
				.first<{ r2_key: string; width: number; height: number }>();
			if (!media) throw fail('avatar', 'Upload the photo again.');
			if (media.width !== media.height) throw fail('avatar', 'Crop the photo to a square.');
			if (media.r2_key.endsWith('.gif')) throw fail('avatar', 'Use a WebP, PNG or JPEG image.');
			key = media.r2_key;
		}
		oldAvatar =
			(
				await env.DB.prepare('SELECT avatar_key FROM users WHERE id = ?')
					.bind(me.id)
					.first<{ avatar_key: string | null }>()
			)?.avatar_key ?? null;
		if (oldAvatar === key) oldAvatar = null;
		set('avatar_key', key);
	}
	if (!sets.length && !statements.length) throw errors.badRequest();
	if (sets.length) {
		set('updated_at', now);
		statements.unshift(
			env.DB.prepare(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`).bind(...params, me.id)
		);
	}
	try {
		await env.DB.batch(statements);
	} catch (problem) {
		// Two members saving the same free handle at once: the unique index decides.
		if (String(problem).includes('UNIQUE') && String(problem).includes('handle'))
			throw fail('handle_taken', 'That handle is taken.', 409);
		throw problem;
	}
	// The picture it replaced is deleted from storage once nothing else uses it.
	if (oldAvatar) await releaseMedia(env, me.id, [oldAvatar.slice(0, 64)]).catch(() => 0);
	return { saved: true };
}

type UserRow = {
	id: string;
	handle: string;
	display_name: string;
	one_liner: string | null;
	bio: string | null;
	city: string | null;
	links: string;
	open_to: string;
	age_band: string | null;
	status: string;
	role: string;
	is_builder: number;
	craft_rank: string;
	accent: string | null;
	motif: string | null;
	prefs: string;
	karma: number;
	build_count: number;
	feedback_given: number;
	feedback_helpful: number;
	follower_count: number;
	following_count: number;
	created_at: number;
	cooloff_until?: number | null;
	avatar_key?: string | null;
};

const json = <T>(s: string | null, d: T): T => {
	try {
		return s ? (JSON.parse(s) as T) : d;
	} catch {
		return d;
	}
};

/** null: no such member. { redirect }: an old handle still pointing at its owner. */
/** A mute or suspension that is still running (an expired one is treated as active). */
function coolingOff(u: { status: string; cooloff_until?: number | null }, now = Date.now()) {
	return u.status === 'cooloff' && (u.cooloff_until ?? 0) > now;
}

export async function findProfile(db: Db, handle: string, now = Date.now()) {
	const u = await db.first<UserRow>(
		`SELECT id, handle, display_name, one_liner, bio, city, links, open_to, age_band, status, role, is_builder,
		        craft_rank, accent, motif, prefs, karma, build_count, feedback_given, feedback_helpful,
		        follower_count, following_count, created_at, cooloff_until, avatar_key
		   FROM users WHERE handle = ?`,
		handle
	);
	if (u) return { user: u };
	const old = await db.first<{ handle: string }>(
		`SELECT u.handle FROM handle_history h JOIN users u ON u.id = h.user_id
		  WHERE h.old_handle = ? AND h.released_at > ?`,
		handle,
		now - HANDLE_CHANGE_MS
	);
	return old ? { redirect: old.handle } : null;
}

export type BuildRow = {
	id: string;
	slug: string;
	name: string;
	one_liner: string;
	build_status: BuildStatus;
	stack: string;
	score: number;
	feedback_count: number;
	build_score: number;
	created_at: number;
	featured_order: number | null;
};

export function buildCard(
	r: BuildRow,
	u: { handle: string; display_name: string },
	mask: Masking
): BuildCardData {
	return {
		id: r.id,
		url: postUrl({ id: r.id, slug: r.slug, type: 'build' }),
		name: line(r.name, mask),
		oneLiner: line(r.one_liner, mask),
		status: r.build_status,
		cover: null,
		builder: { handle: u.handle, name: u.display_name },
		stack: json<string[]>(r.stack, []),
		score: Math.round(r.score),
		feedbackCount: r.feedback_count
	};
}

export const BUILD_COLS = `p.id, p.slug, b.name, b.one_liner, b.build_status, b.stack, p.score, b.feedback_count,
	b.build_score, p.created_at, b.featured_order`;

/** Everything above the tabs plus the side blocks. */
export async function loadProfile(
	db: Db,
	viewer: SessionUser | null,
	u: UserRow,
	now = Date.now()
) {
	const own = !!viewer && viewer.id === u.id;
	const mask = await masking(db, viewer);
	const prefs = json<Record<string, unknown>>(u.prefs, {});
	// Private-community, community-hidden and Mature builds stay off the profile (spec › Profile).
	const vis = visiblePostSql(viewer, 'p', now);
	const hiddenBlocks = ((prefs.profile as { hiddenBlocks?: string[] } | undefined)?.hiddenBlocks ??
		[]) as string[];
	const [blocked, following, featured, marks, recent, communities, header, skills] =
		await Promise.all([
			viewer && !own
				? db.first('SELECT 1 FROM blocks WHERE user_id = ? AND blocked_id = ?', viewer.id, u.id)
				: null,
			viewer && !own
				? db.first(
						"SELECT 1 FROM follows WHERE follower_id = ? AND followee_type = 'user' AND followee_id = ?",
						viewer.id,
						u.id
					)
				: null,
			db.all<BuildRow>(
				`SELECT ${BUILD_COLS} FROM posts p INDEXED BY posts_author_created JOIN builds b ON b.post_id = p.id
			  WHERE p.author_id = ? AND p.type = 'build' AND p.is_mature = 0 AND ${vis.sql} AND b.featured_order IS NOT NULL
			  ORDER BY b.featured_order LIMIT 6`,
				u.id,
				...vis.params
			),
			db.all<{ mark: string; earned_at: number }>(
				'SELECT mark, earned_at FROM marks WHERE user_id = ? ORDER BY earned_at',
				u.id
			),
			// Side blocks: launches by month (last 12) and the top stack tags, from the latest 200 builds.
			db.all<{ stack: string; created_at: number; build_status: string }>(
				`SELECT b.stack, p.created_at, b.build_status FROM posts p INDEXED BY posts_author_created
			   JOIN builds b ON b.post_id = p.id
			  WHERE p.author_id = ? AND p.type = 'build' AND p.is_mature = 0 AND ${vis.sql} ORDER BY p.created_at DESC LIMIT 200`,
				u.id,
				...vis.params
			),
			db.all<{ slug: string; name: string }>(
				`SELECT c.slug, c.name FROM community_members m JOIN communities c ON c.id = m.community_id
			  WHERE m.user_id = ? AND c.archived = 0 ORDER BY m.created_at DESC LIMIT 8`,
				u.id
			),
			db.all<{
				kind: string;
				title: string;
				organisation: string | null;
				details: string;
				visibility: string;
			}>(
				`SELECT kind, title, organisation, details, visibility FROM career_entries
			  WHERE user_id = ? AND show_in_header = 1 AND is_current = 1 AND kind IN ('experience', 'education')`,
				u.id
			),
			db.all<{ title: string; details: string; visibility: string }>(
				`SELECT title, details, visibility FROM career_entries INDEXED BY career_entries_user
			  WHERE user_id = ? AND kind = 'skill' ORDER BY sort_order, created_at LIMIT 5`,
				u.id
			)
		]);
	const member = !!viewer && viewer.status === 'active';
	const canSee = (v: string) => own || v === 'public' || (v === 'members' && member);
	const career = json<{ show?: boolean; hiddenSections?: string[] }>(
		JSON.stringify(prefs.career ?? {}),
		{}
	);
	const careerVisible = own || career.show !== false;
	// Sections the member hid in Settings › Career stay out of the header too.
	const hidden = new Set(own ? [] : (career.hiddenSections ?? []));

	const months = new Map<string, number>();
	const tags = new Map<string, number>();
	for (const b of recent) {
		const d = new Date(b.created_at + 5.5 * 3_600_000);
		const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
		months.set(key, (months.get(key) ?? 0) + 1);
		for (const t of json<string[]>(b.stack, [])) tags.set(t, (tags.get(t) ?? 0) + 1);
	}
	const shipping: { month: string; count: number }[] = [];
	const nowIst = new Date(now + 5.5 * 3_600_000);
	for (let i = 11; i >= 0; i--) {
		const d = new Date(Date.UTC(nowIst.getUTCFullYear(), nowIst.getUTCMonth() - i, 1));
		const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
		shipping.push({ month: key, count: months.get(key) ?? 0 });
	}
	const earned = new Map(marks.map((m) => [m.mark, m.earned_at]));
	const m = (s: string | null) => line(s, mask);
	const headerPicks = careerVisible
		? header
				.filter((h) => canSee(h.visibility) && !hidden.has(h.kind))
				.map((h) => {
					const d = json<{ degree?: string; field?: string }>(h.details, {});
					return h.kind === 'experience'
						? `${h.title}${h.organisation ? ` at ${h.organisation}` : ''}`
						: `${[d.degree, d.field].filter(Boolean).join(' ') || 'Studying'} at ${h.organisation ?? ''}`;
				})
		: [];

	return {
		profile: {
			id: u.id,
			handle: u.handle,
			name: u.display_name,
			avatarKey: u.avatar_key ?? null,
			oneLiner: m(u.one_liner),
			bio: m(u.bio),
			city: u.city,
			links: json<{ kind: string; url: string }[]>(u.links, []),
			openTo: json<string[]>(u.open_to, []),
			isBuilder: u.is_builder === 1,
			isAdmin: u.role === 'admin',
			craftRank: u.craft_rank,
			craftLabel: craftLabel(u.craft_rank),
			accent: (u.accent ?? 'terracotta') as (typeof ACCENTS)[number],
			motif: (u.motif ?? 'leaf') as (typeof MOTIFS)[number],
			joinedAt: u.created_at,
			followers: u.follower_count,
			following: u.following_count,
			teen: u.age_band === '14-17',
			/** The member turned off "Allow search engines to show my profile". */
			searchHidden: prefs.searchIndex === false,
			suspended: u.status === 'banned' || coolingOff(u),
			suspendedUntil: coolingOff(u) ? (u.cooloff_until ?? null) : null,
			headerPicks,
			skills:
				careerVisible && !hidden.has('skill')
					? skills.filter((s) => canSee(s.visibility)).map((s) => s.title)
					: []
		},
		own,
		blocked: !!blocked,
		viewerFollows: !!following,
		featured: featured.map((r) => buildCard(r, u, mask)),
		marks: MARKS.map((def) => ({
			id: def.id,
			earned: earned.has(def.id),
			earnedAt: earned.get(def.id) ?? null
		})),
		blocks: {
			hidden: hiddenBlocks,
			shipping,
			feedback: { given: u.feedback_given, helpful: u.feedback_helpful },
			stack: [...tags.entries()]
				.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
				.slice(0, 8)
				.map(([t]) => t),
			communities
		},
		buildCount: u.build_count
	};
}

type Cursor = { k: number; id: string };
const enc = (c: Cursor) => btoa(JSON.stringify(c)).replace(/=+$/, '');
function dec(s: string | null): Cursor | null {
	if (!s || s.length > 200) return null;
	try {
		const c = JSON.parse(atob(s)) as Cursor;
		return typeof c.k === 'number' && /^[0-9A-Z]{26}$/.test(c.id) ? c : null;
	} catch {
		return null;
	}
}

/** Builds tab: by build score (default) or newest, keyset-paged. */
export async function profileBuilds(
	db: Db,
	viewer: SessionUser | null,
	u: { id: string; handle: string; display_name: string },
	sort: 'score' | 'newest',
	cursor: string | null
) {
	const cur = dec(cursor);
	const key = sort === 'score' ? 'b.build_score' : 'p.created_at';
	const vis = visiblePostSql(viewer);
	const rows = await db.all<BuildRow & { k: number }>(
		`SELECT ${BUILD_COLS}, ${key} AS k FROM posts p INDEXED BY posts_author_created
		   JOIN builds b ON b.post_id = p.id
		  WHERE p.author_id = ? AND p.type = 'build' AND p.is_mature = 0 AND ${vis.sql}
		    ${cur ? `AND (${key} < ? OR (${key} = ? AND p.id < ?))` : ''}
		  ORDER BY ${key} DESC, p.id DESC LIMIT ?`,
		u.id,
		...vis.params,
		...(cur ? [cur.k, cur.k, cur.id] : []),
		PAGE + 1
	);
	const mask = await masking(db, viewer);
	const page = rows.slice(0, PAGE);
	const last = page.at(-1);
	return {
		items: page.map((r) => buildCard(r, u, mask)),
		nextCursor: rows.length > PAGE && last ? enc({ k: last.k, id: last.id }) : null
	};
}

/** Cuts by code points, so an emoji is never split into a broken character (L11). */
export function excerptOf(text: string, max: number): string {
	const chars = Array.from(text);
	return chars.length > max ? `${chars.slice(0, max - 3).join('')}…` : text;
}

/** Posts tab: everything that isn't a build, newest first. */
export async function profilePosts(
	db: Db,
	viewer: SessionUser | null,
	userId: string,
	cursor: string | null
) {
	const cur = dec(cursor);
	type Row = {
		id: string;
		slug: string;
		type: string;
		title: string | null;
		body: string;
		body_masked: string;
		comment_count: number;
		score: number;
		created_at: number;
	};
	// Live, original posts the viewer may see: not hidden by a community's mods (L12), not in a
	// private community they aren't in, not Mature (profiles never list Mature posts).
	const vis = visiblePostSql(viewer);
	const filters = `p.type != 'build' AND p.is_mature = 0 AND p.listed = 1 AND p.repost = 0 AND ${vis.sql}`;
	// The pinned post leads the first page and is left out of the list below it.
	const pin = await db.first<{ pinned_post_id: string | null }>(
		'SELECT pinned_post_id FROM users WHERE id = ?',
		userId
	);
	const pinnedId = pin?.pinned_post_id ?? '';
	const cols =
		'p.id, p.slug, p.type, p.title, p.body, p.body_masked, p.comment_count, p.score, p.created_at';
	const [rows, pinned] = await Promise.all([
		db.all<Row>(
			`SELECT ${cols} FROM posts p INDEXED BY posts_author_created
			  WHERE p.author_id = ? AND ${filters} AND p.id != ?
			    ${cur ? 'AND (p.created_at < ? OR (p.created_at = ? AND p.id < ?))' : ''}
			  ORDER BY p.created_at DESC, p.id DESC LIMIT ?`,
			userId,
			...vis.params,
			pinnedId,
			...(cur ? [cur.k, cur.k, cur.id] : []),
			PAGE + 1
		),
		!cur && pinnedId
			? db.first<Row>(
					`SELECT ${cols} FROM posts p WHERE p.id = ? AND p.author_id = ? AND ${filters}`,
					pinnedId,
					userId,
					...vis.params
				)
			: null
	]);
	const mask = await masking(db, viewer);
	const page = rows.slice(0, PAGE);
	const last = page.at(-1);
	return {
		items: [...(pinned ? [{ ...pinned, pinned: true }] : []), ...page].map((p) => {
			const body = (mask.mask ? p.body_masked : p.body).replace(/[#>*_`[\]()!-]/g, '').trim();
			const title = line(p.title, mask);
			return {
				id: p.id,
				url: postUrl(p),
				title,
				excerpt: excerptOf(body, 200),
				commentCount: p.comment_count,
				score: Math.round(p.score),
				createdAt: p.created_at,
				pinned: 'pinned' in p
			};
		}),
		nextCursor: rows.length > PAGE && last ? enc({ k: last.created_at, id: last.id }) : null
	};
}

/** Feedback tab: reviews this member gave, only on builds whose authors made feedback public. */
export async function profileFeedback(
	db: Db,
	viewer: SessionUser | null,
	userId: string,
	cursor: string | null
) {
	const cur = dec(cursor);
	const rows = await db.all<{
		id: string;
		build_id: string;
		slug: string;
		name: string;
		idea: number;
		design: number;
		execution: number;
		usefulness: number;
		works: string | null;
		is_full: number;
		helpful_at: number | null;
		created_at: number;
	}>(
		`SELECT f.id, f.build_id, p.slug, b.name, f.idea, f.design, f.execution, f.usefulness, f.works, f.is_full,
		        f.helpful_at, f.created_at
		   FROM feedback f JOIN builds b ON b.post_id = f.build_id JOIN posts p ON p.id = f.build_id
		  WHERE f.reviewer_id = ? AND b.feedback_private = 0 AND p.status = 'live' AND p.is_mature = 0
		    ${cur ? 'AND (f.created_at < ? OR (f.created_at = ? AND f.id < ?))' : ''}
		  ORDER BY f.created_at DESC, f.id DESC LIMIT ?`,
		userId,
		...(cur ? [cur.k, cur.k, cur.id] : []),
		PAGE + 1
	);
	const mask = await masking(db, viewer);
	const page = rows.slice(0, PAGE);
	const last = page.at(-1);
	return {
		items: page.map((f) => ({
			id: f.id,
			build: { name: line(f.name, mask), url: `/b/${f.build_id}/${f.slug}` },
			average: Math.round(((f.idea + f.design + f.execution + f.usefulness) / 4) * 10) / 10,
			isFull: f.is_full === 1,
			works: line(f.works, mask),
			helpful: !!f.helpful_at,
			createdAt: f.created_at
		})),
		nextCursor: rows.length > PAGE && last ? enc({ k: last.created_at, id: last.id }) : null
	};
}
