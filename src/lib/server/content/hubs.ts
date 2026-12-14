// Project hubs (build-spec › Project hub): one project's builds and devlogs on a timeline.
// The owner edits and archives; collaborators on a build in the hub can add devlogs to it.
import { visiblePostSql } from './visibility.ts';
import { excerptOf } from './profile.ts';
import type { Db } from '../db.ts';
import type { SessionUser } from '../auth/session.ts';
import { ApiError, errors } from '../errors.ts';
import { ulid } from '../../shared/ulid.ts';
import { slugify } from '../../shared/slug.ts';
import { isAdmin, masksSwears, type Actor } from '../permissions.ts';
import { maskText } from './swears.ts';
import { postUrl } from './posts.ts';

export const HUB_NAME_MAX = 60;
export const HUB_DESC_MAX = 500;
const PAGE = 25;
const fail = (code: string, message: string, status = 400) => new ApiError(status, code, message);

type HubRow = {
	id: string;
	slug: string;
	owner_id: string;
	name: string;
	description: string | null;
	archived: number;
	created_at: number;
};

function parseHubFields(raw: Record<string, unknown>, partial: boolean) {
	const out: { name?: string; description?: string | null; archived?: boolean } = {};
	if (!partial || 'name' in raw) {
		const name = typeof raw.name === 'string' ? raw.name.trim() : '';
		if (!name) throw fail('name', 'Give the hub a name.');
		if ([...name].length > HUB_NAME_MAX)
			throw fail('name', `Names are up to ${HUB_NAME_MAX} characters.`);
		out.name = name;
	}
	if ('description' in raw) {
		const d = typeof raw.description === 'string' ? raw.description.trim() : '';
		if ([...d].length > HUB_DESC_MAX)
			throw fail('description', `Descriptions are up to ${HUB_DESC_MAX} characters.`);
		out.description = d || null;
	}
	if ('archived' in raw) {
		if (typeof raw.archived !== 'boolean') throw errors.badRequest();
		out.archived = raw.archived;
	}
	return out;
}

export async function createHub(
	env: Env,
	me: Actor,
	raw: Record<string, unknown>,
	now = Date.now()
) {
	const f = parseHubFields(raw, false);
	const base = slugify(f.name!) || 'hub';
	let slug = base;
	for (let i = 2; i < 50; i++) {
		const taken = await env.DB.prepare('SELECT 1 FROM hubs WHERE slug = ?').bind(slug).first();
		if (!taken) break;
		slug = `${base}-${i}`;
	}
	const id = ulid(now);
	await env.DB.prepare(
		'INSERT INTO hubs (id, slug, owner_id, name, description, created_at) VALUES (?, ?, ?, ?, ?, ?)'
	)
		.bind(id, slug, me.id, f.name, f.description ?? null, now)
		.run();
	return { id, slug, name: f.name!, url: `/hub/${slug}` };
}

async function loadHubRow(env: Env, id: string): Promise<HubRow> {
	const h = await env.DB.prepare('SELECT * FROM hubs WHERE id = ?').bind(id).first<HubRow>();
	if (!h) throw errors.notFound();
	return h;
}

export async function patchHub(env: Env, me: Actor, id: string, raw: Record<string, unknown>) {
	const h = await loadHubRow(env, id);
	if (h.owner_id !== me.id) throw errors.forbidden('Only the hub owner can change it.');
	const f = parseHubFields(raw, true);
	await env.DB.prepare(
		'UPDATE hubs SET name = COALESCE(?, name), description = CASE WHEN ? THEN ? ELSE description END, archived = COALESCE(?, archived) WHERE id = ?'
	)
		.bind(
			f.name ?? null,
			'description' in f ? 1 : 0,
			f.description ?? null,
			f.archived === undefined ? null : f.archived ? 1 : 0,
			id
		)
		.run();
	return { ok: true };
}

/** Owner, or a confirmed collaborator on a build in the hub. */
export async function canPostInHub(env: Env, userId: string, hubId: string): Promise<boolean> {
	const h = await env.DB.prepare('SELECT owner_id, archived FROM hubs WHERE id = ?')
		.bind(hubId)
		.first<{ owner_id: string; archived: number }>();
	if (!h || h.archived) return false;
	if (h.owner_id === userId) return true;
	return !!(await env.DB.prepare(
		`SELECT 1 FROM collaborators c JOIN posts p ON p.id = c.build_id
		  WHERE c.user_id = ? AND c.confirmed = 1 AND c.left_at IS NULL AND p.hub_id = ? LIMIT 1`
	)
		.bind(userId, hubId)
		.first());
}

/** "Add existing post": one of the member's own builds or devlogs. */
export async function setPostHub(
	env: Env,
	me: Actor,
	hubId: string,
	postId: unknown,
	add: boolean
) {
	if (typeof postId !== 'string' || !/^[0-9A-Z]{26}$/.test(postId)) throw errors.badRequest();
	const p = await env.DB.prepare('SELECT author_id, type, status, hub_id FROM posts WHERE id = ?')
		.bind(postId)
		.first<{ author_id: string; type: string; status: string; hub_id: string | null }>();
	if (!p || p.status === 'deleted' || p.status === 'removed') throw errors.notFound();
	if (p.author_id !== me.id) throw errors.forbidden('Only your own posts.');
	if (p.type !== 'build' && p.type !== 'devlog')
		throw fail('type', 'Hubs hold builds and devlogs.');
	if (add) {
		if (!(await canPostInHub(env, me.id, hubId))) throw errors.forbidden();
		await env.DB.prepare('UPDATE posts SET hub_id = ? WHERE id = ?').bind(hubId, postId).run();
	} else if (p.hub_id === hubId) {
		await env.DB.prepare('UPDATE posts SET hub_id = NULL WHERE id = ?').bind(postId).run();
	}
	return { hubId: add ? hubId : null };
}

/** Hubs the member can post into: their own, then ones they collaborate in. */
export async function myHubs(db: Db, me: SessionUser) {
	const own = await db.all<{ id: string; name: string }>(
		'SELECT id, name FROM hubs WHERE owner_id = ? AND archived = 0 ORDER BY created_at DESC LIMIT 25',
		me.id
	);
	const shared = await db.all<{ id: string; name: string }>(
		`SELECT DISTINCT h.id, h.name FROM collaborators c JOIN posts p ON p.id = c.build_id JOIN hubs h ON h.id = p.hub_id
		  WHERE c.user_id = ? AND c.confirmed = 1 AND c.left_at IS NULL AND h.archived = 0 LIMIT 25`,
		me.id
	);
	const seen = new Set(own.map((h) => h.id));
	return [...own, ...shared.filter((h) => !seen.has(h.id))];
}

export type TimelineItem = {
	id: string;
	url: string;
	type: 'build' | 'devlog';
	title: string;
	excerpt: string;
	commentCount: number;
	createdAt: number;
	authorName: string;
};

type TimelineRow = {
	id: string;
	type: 'build' | 'devlog';
	title: string | null;
	body_masked: string;
	body: string;
	slug: string;
	comment_count: number;
	created_at: number;
	name: string | null;
	display_name: string | null;
};

/** Newest-first builds and devlogs in a hub, keyset-paged on (created_at, id). */
export async function hubTimeline(
	db: Db,
	me: SessionUser | null,
	hubId: string,
	opts: { cursor: string | null; types?: ('build' | 'devlog')[]; limit?: number }
) {
	const limit = opts.limit ?? PAGE;
	const types = opts.types ?? ['build', 'devlog'];
	const cur = parseCursor(opts.cursor);
	const vis = visiblePostSql(me);
	const rows = await db.all<TimelineRow>(
		`SELECT p.id, p.type, p.title, p.body, p.body_masked, p.slug, p.comment_count, p.created_at, b.name, u.display_name
		   FROM posts p INDEXED BY posts_hub_created
		   LEFT JOIN builds b ON b.post_id = p.id LEFT JOIN users u ON u.id = p.author_id
		  WHERE p.hub_id = ? AND p.is_mature = 0 AND ${vis.sql} AND p.type IN (${types.map(() => '?').join(',')})
		    ${cur ? 'AND (p.created_at < ? OR (p.created_at = ? AND p.id < ?))' : ''}
		  ORDER BY p.created_at DESC, p.id DESC LIMIT ?`,
		hubId,
		...vis.params,
		...types,
		...(cur ? [cur.t, cur.t, cur.id] : []),
		limit + 1
	);
	const mask = masksSwears(me);
	const page = rows.slice(0, limit);
	const items: TimelineItem[] = page.map((r) => {
		const title = r.name ?? r.title ?? '';
		const body = (mask ? r.body_masked : r.body).replace(/[#>*_`[\]()!-]/g, '').trim();
		return {
			id: r.id,
			url: postUrl(r),
			type: r.type,
			title: mask ? maskText(title) : title,
			excerpt: excerptOf(body, 160),
			commentCount: r.comment_count,
			createdAt: r.created_at,
			authorName: r.display_name ?? '[deleted]'
		};
	});
	const last = page.at(-1);
	return {
		items,
		nextCursor: rows.length > limit && last ? `${last.created_at}.${last.id}` : null
	};
}

function parseCursor(c: string | null): { t: number; id: string } | null {
	const m = c ? /^(\d{1,15})\.([0-9A-Z]{26})$/.exec(c) : null;
	return m ? { t: Number(m[1]), id: m[2]! } : null;
}

export async function loadHubPage(
	db: Db,
	me: SessionUser | null,
	slug: string,
	cursor: string | null
) {
	const h = await db.first<HubRow & { handle: string; display_name: string }>(
		`SELECT h.*, u.handle, u.display_name FROM hubs h JOIN users u ON u.id = h.owner_id WHERE h.slug = ?`,
		slug
	);
	if (!h) return null;
	const [timeline, builds, following, collaborators] = await Promise.all([
		hubTimeline(db, me, h.id, { cursor }),
		db.all<{
			id: string;
			slug: string;
			name: string;
			one_liner: string;
			build_status: string;
			stack: string;
			cover_key: string | null;
			score: number;
			build_score: number;
		}>(
			`SELECT p.id, p.slug, b.name, b.one_liner, b.build_status, b.stack, b.cover_key, p.score, b.build_score
			   FROM posts p INDEXED BY posts_hub_created JOIN builds b ON b.post_id = p.id
			  WHERE p.hub_id = ? AND p.type = 'build' AND p.status = 'live' AND p.is_mature = 0 ORDER BY p.created_at DESC LIMIT 25`,
			h.id
		),
		me
			? db.first(
					"SELECT 1 FROM follows WHERE follower_id = ? AND followee_type = 'hub' AND followee_id = ?",
					me.id,
					h.id
				)
			: null,
		db.all<{ handle: string; display_name: string }>(
			`SELECT DISTINCT u.handle, u.display_name FROM posts p INDEXED BY posts_hub_created
			   JOIN collaborators c ON c.build_id = p.id JOIN users u ON u.id = c.user_id
			  WHERE p.hub_id = ? AND c.confirmed = 1 AND c.left_at IS NULL LIMIT 10`,
			h.id
		)
	]);
	const stack = [
		...new Set(
			builds.flatMap((b) => {
				try {
					return JSON.parse(b.stack) as string[];
				} catch {
					return [];
				}
			})
		)
	].slice(0, 12);
	const latest = builds[0];
	const mask = masksSwears(me);
	return {
		hub: {
			id: h.id,
			slug: h.slug,
			name: mask ? maskText(h.name) : h.name,
			description: h.description && mask ? maskText(h.description) : h.description,
			archived: h.archived === 1,
			createdAt: h.created_at
		},
		owner: { handle: h.handle, name: h.display_name },
		collaborators: collaborators.map((c) => ({ handle: c.handle, name: c.display_name })),
		stack,
		latestBuild: latest
			? {
					id: latest.id,
					url: postUrl({ id: latest.id, slug: latest.slug, type: 'build' }),
					name: mask ? maskText(latest.name) : latest.name,
					oneLiner: mask ? maskText(latest.one_liner) : latest.one_liner,
					status: latest.build_status,
					coverKey: latest.cover_key,
					upvotes: Math.round(latest.score)
				}
			: null,
		timeline,
		isOwner: !!me && me.id === h.owner_id,
		canManage: !!me && (me.id === h.owner_id || isAdmin(me)),
		following: !!following
	};
}
