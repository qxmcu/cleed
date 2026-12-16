// Communities (blueprint › Cleed Communities; build-spec › Screens › communities, Key user flow
// 9): the directory, the community page, membership (join, leave, mute, notification level)
// and creating one (any member: one a day, up to 3 owned). Mod tools live in moderation/community.ts.
import type { SessionUser } from '../auth/session.ts';
import { Db } from '../db.ts';
import { ApiError, errors } from '../errors.ts';
import { consentStatement } from '../consent.ts';
import { requireWriter } from '../permissions.ts';
import { enforceWriteLimit } from '../ratelimit.ts';
import { ulid } from '../../shared/ulid.ts';
import { canSeeCommunity } from './private-communities.ts';
import { departGroups } from '../dm/groups.ts';
import {
	checkUserFlair,
	communityFlairs,
	defaultFlairStatements,
	joinStatement
} from './community-flairs.ts';
import { FLAIRS } from '../../shared/catalog.ts';
import { POST_TYPES } from '../../shared/post-rules.ts';
import type { CommunityCardData } from '../../shared/view-types.ts';
import {
	parseBanner,
	BANNER_COLORS,
	BANNER_MOTIFS,
	COMMUNITY_CATEGORIES,
	DESCRIPTION_MAX,
	NAME_MAX,
	NAME_MIN,
	NOTIFY_LEVELS,
	ONE_LINER_MAX,
	OWNED_MAX,
	RESERVED_SLUGS,
	RULES_MAX,
	communitySlug,
	type BannerColor,
	type CommunitySort
} from '../../shared/communities.ts';

const PAGE = 25;
const WEEK = 7 * 86_400_000;

type Row = {
	id: string;
	slug: string;
	name: string;
	one_liner: string | null;
	banner: string;
	member_count: number;
	posts_week: number;
	created_at: number;
	last_post_at: number | null;
};

export { parseBanner };

const card = (r: Row, joined: Set<string>): CommunityCardData => ({
	slug: r.slug,
	name: r.name,
	oneLiner: r.one_liner ?? '',
	memberCount: r.member_count,
	postsThisWeek: r.posts_week,
	joined: joined.has(r.id),
	banner: { color: parseBanner(r.banner).color }
});

async function joinedOf(db: Db, me: SessionUser | null, ids: string[]) {
	if (!me || !ids.length) return new Set<string>();
	const rows = await db.all<{ community_id: string }>(
		`SELECT community_id FROM community_members WHERE user_id = ? AND community_id IN (${ids.map(() => '?').join(',')})`,
		me.id,
		...ids
	);
	return new Set(rows.map((r) => r.community_id));
}

/** What creation eligibility depends on: live communities owned, and the newest one created. */
export type Owned = { n: number; last: number | null };

const DAY = 86_400_000;

/**
 * Who may create a community now, and why not (shown on /c). Any member who can post may create
 * one: one a day, up to OWNED_MAX live communities. Admins are exempt.
 */
export function createEligibility(me: SessionUser | null, owned: Owned, now = Date.now()) {
	if (!me) return { ok: false, reason: 'Sign in to create a community.' };
	if (me.role === 'admin') return { ok: true, reason: null };
	if (owned.n >= OWNED_MAX)
		return { ok: false, reason: `You own ${OWNED_MAX} communities already.` };
	if (owned.last !== null && now - owned.last < DAY)
		return { ok: false, reason: 'You can create one community a day.', retry: true };
	return { ok: true, reason: null };
}

/** Archived communities still count towards the one-a-day limit. Uses communities_owner. */
export async function ownedBy(db: Db, me: SessionUser | null): Promise<Owned> {
	if (!me) return { n: 0, last: null };
	const r = await db.first<{ n: number | null; last: number | null }>(
		'SELECT sum(archived = 0) AS n, max(created_at) AS last FROM communities WHERE owner_id = ?',
		me.id
	);
	return { n: r?.n ?? 0, last: r?.last ?? null };
}

export async function listCommunities(
	env: Env,
	db: Db,
	me: SessionUser | null,
	opts: { q: string; sort: CommunitySort; category: string; cursor: string | null },
	now = Date.now()
) {
	const q = opts.q.trim().slice(0, 40);
	const category = COMMUNITY_CATEGORIES.some((c) => c.id === opts.category) ? opts.category : '';
	// Private communities are invite-only: never listed or searchable.
	const filters = [
		'c.archived = 0',
		"c.visibility = 'public'",
		...(category ? ['c.category = ?'] : []),
		...(q ? ["(c.name LIKE ? ESCAPE '\\' OR c.slug LIKE ? ESCAPE '\\')"] : [])
	];
	const like = `%${q.replace(/[\\%_]/g, (m) => '\\' + m)}%`;
	const params: unknown[] = [
		now - WEEK,
		...(category ? [category] : []),
		...(q ? [like, like] : [])
	];
	const [k, id] = (opts.cursor ?? '').split('~');
	let order: string;
	let index: string;
	if (opts.sort === 'az') {
		index = 'communities_slug';
		order = 'c.slug ASC';
		if (opts.cursor && k) {
			filters.push('c.slug > ?');
			params.push(k);
		}
	} else {
		const col = opts.sort === 'newest' ? 'c.created_at' : 'coalesce(c.last_post_at, 0)';
		index = opts.sort === 'newest' ? 'communities_created' : 'communities_activity';
		order = `${col} DESC, c.id DESC`;
		if (opts.cursor && k && id && /^\d+$/.test(k)) {
			filters.push(`(${col}, c.id) < (?, ?)`);
			params.push(Number(k), id);
		}
	}
	const rows = await db.all<Row>(
		`SELECT c.id, c.slug, c.name, c.one_liner, c.banner, c.member_count, c.created_at, c.last_post_at,
		        (SELECT count(*) FROM posts p INDEXED BY posts_community_created
		          WHERE p.community_id = c.id AND p.created_at > ? AND p.status = 'live') AS posts_week
		   FROM communities c INDEXED BY ${index}
		  WHERE ${filters.join(' AND ')} ORDER BY ${order} LIMIT ?`,
		...params,
		PAGE + 1
	);
	const page = rows.slice(0, PAGE);
	const [joined, owned] = await Promise.all([
		joinedOf(
			db,
			me,
			page.map((r) => r.id)
		),
		ownedBy(db, me)
	]);
	const last = page.at(-1);
	return {
		items: page.map((r) => card(r, joined)),
		nextCursor:
			rows.length > PAGE && last
				? opts.sort === 'az'
					? last.slug
					: `${opts.sort === 'newest' ? last.created_at : (last.last_post_at ?? 0)}~${last.id}`
				: null,
		create: createEligibility(me, owned, now)
	};
}

export type CommunityPage = Awaited<ReturnType<typeof communityPage>>;

export async function communityPage(
	db: Db,
	me: SessionUser | null,
	slug: string,
	now = Date.now()
) {
	const c = await db.first<
		Row & {
			description: string | null;
			category: string | null;
			allow_mature: number;
			allowed_flairs: string;
			allowed_types: string;
			archived: number;
			archived_at: number | null;
			is_official: number;
			owner_id: string | null;
			visibility: string;
			user_flair_required: number;
		}
	>(
		`SELECT c.*, (SELECT count(*) FROM posts p INDEXED BY posts_community_created
		          WHERE p.community_id = c.id AND p.created_at > ? AND p.status = 'live') AS posts_week
		   FROM communities c WHERE c.slug = ?`,
		now - WEEK,
		slug
	);
	if (!c) return null;
	if (!(await canSeeCommunity(db, me, c.id, c.visibility))) return null;
	const [rules, mods, membership, ban, isMod, blocked, flairs] = await Promise.all([
		db.all<{ id: string; position: number; title: string; text: string }>(
			'SELECT id, position, title, text FROM community_rules WHERE community_id = ? ORDER BY position LIMIT 10',
			c.id
		),
		db.all<{ handle: string; name: string; is_owner: number }>(
			`SELECT u.handle, u.display_name AS name, m.is_owner FROM community_mods m JOIN users u ON u.id = m.user_id
			  WHERE m.community_id = ? ORDER BY m.is_owner DESC, m.created_at LIMIT 6`,
			c.id
		),
		me
			? db.first<{
					notify_level: string;
					muted: number;
					user_flair_id: string | null;
					rules_accepted_at: number | null;
				}>(
					'SELECT notify_level, muted, user_flair_id, rules_accepted_at FROM community_members WHERE community_id = ? AND user_id = ?',
					c.id,
					me.id
				)
			: null,
		me
			? db.first<{ reason: string; expires_at: number | null }>(
					'SELECT reason, expires_at FROM community_bans WHERE community_id = ? AND user_id = ? AND (expires_at IS NULL OR expires_at > ?)',
					c.id,
					me.id,
					now
				)
			: null,
		me
			? db.first('SELECT 1 FROM community_mods WHERE community_id = ? AND user_id = ?', c.id, me.id)
			: null,
		me
			? db.first(
					'SELECT 1 FROM community_blocks WHERE user_id = ? AND community_id = ?',
					me.id,
					c.id
				)
			: null,
		communityFlairs(db, c.id)
	]);
	const json = (s: string) => {
		try {
			return JSON.parse(s) as string[];
		} catch {
			return [];
		}
	};
	return {
		community: {
			id: c.id,
			slug: c.slug,
			name: c.name,
			oneLiner: c.one_liner ?? '',
			description: c.description ?? '',
			category: c.category,
			banner: parseBanner(c.banner),
			memberCount: c.member_count,
			postsThisWeek: c.posts_week,
			official: c.is_official === 1,
			allowMature: c.allow_mature === 1,
			allowedFlairs: json(c.allowed_flairs),
			allowedTypes: json(c.allowed_types),
			archived: c.archived === 1,
			archivedAt: c.archived_at,
			createdAt: c.created_at,
			private: c.visibility === 'private',
			userFlairRequired: c.user_flair_required === 1
		},
		postFlairs: flairs.post,
		userFlairs: flairs.user,
		rules,
		mods: mods.map((m) => ({ handle: m.handle, name: m.name, owner: m.is_owner === 1 })),
		membership: membership
			? {
					notifyLevel: membership.notify_level,
					muted: membership.muted === 1,
					userFlairId: membership.user_flair_id,
					// Joined before the rules or a mandatory flair existed (or through onboarding):
					// the page asks them to finish joining before they post.
					needsTerms:
						(rules.length > 0 && !membership.rules_accepted_at) ||
						(c.user_flair_required === 1 && !membership.user_flair_id)
				}
			: null,
		banned: ban ? { reason: ban.reason, until: ban.expires_at } : null,
		blocked: !!blocked,
		canModerate: !!me && (me.role === 'admin' || !!isMod || c.owner_id === me.id),
		isOwner: !!me && (me.role === 'admin' || c.owner_id === me.id)
	};
}

async function communityBySlug(db: Db, slug: string) {
	const c = await db.first<{ id: string; archived: number; visibility: string }>(
		'SELECT id, archived, visibility FROM communities WHERE slug = ?',
		slug
	);
	if (!c) throw errors.notFound();
	return c;
}

const recount = (env: Env, id: string) =>
	env.DB.prepare(
		'UPDATE communities SET member_count = (SELECT count(*) FROM community_members WHERE community_id = ?1) WHERE id = ?1'
	).bind(id);

export async function joinCommunity(
	env: Env,
	me: SessionUser | null,
	slug: string,
	input: Record<string, unknown> = {},
	now = Date.now()
) {
	const user = requireWriter(me);
	const db = new Db(env.DB);
	const c = await communityBySlug(db, slug);
	if (c.archived) throw new ApiError(409, 'archived', 'This community is read-only.');
	// Private communities take new members by invite only; members can still finish the terms.
	if (
		c.visibility === 'private' &&
		!(await db.first(
			'SELECT 1 FROM community_members WHERE community_id = ? AND user_id = ?',
			c.id,
			user.id
		))
	)
		throw new ApiError(
			403,
			'invite_only',
			'This community is invite-only. Ask a moderator for an invite link.'
		);
	// Rules to accept and a user flair to pick, when the community asks for them.
	const join = await joinStatement(env, db, c.id, user.id, input, now);
	if (!join) return { joined: true };
	await env.DB.batch([
		join,
		// Joining a community the member had blocked lifts the block.
		env.DB.prepare('DELETE FROM community_blocks WHERE user_id = ? AND community_id = ?').bind(
			user.id,
			c.id
		),
		recount(env, c.id)
	]);
	return { joined: true };
}

/**
 * Blocks a community for the member only: its posts leave their feeds and search, and they
 * leave it if they were a member. Owners and mods can't block a community they run.
 */
export async function blockCommunity(env: Env, me: SessionUser | null, slug: string) {
	if (!me) throw errors.unauthorized();
	const db = new Db(env.DB);
	const c = await communityBySlug(db, slug);
	if (
		await db.first(
			'SELECT 1 FROM community_mods WHERE community_id = ? AND user_id = ?',
			c.id,
			me.id
		)
	)
		throw new ApiError(
			409,
			'moderator',
			'You moderate this community, so you can’t block it. Step down first.'
		);
	await env.DB.batch([
		env.DB.prepare(
			'INSERT OR IGNORE INTO community_blocks (user_id, community_id, created_at) VALUES (?, ?, ?)'
		).bind(me.id, c.id, Date.now()),
		env.DB.prepare('DELETE FROM community_members WHERE community_id = ? AND user_id = ?').bind(
			c.id,
			me.id
		),
		recount(env, c.id)
	]);
	await departGroups(env, me.id, { communityId: c.id });
	return { blocked: true };
}

export async function unblockCommunity(env: Env, me: SessionUser | null, slug: string) {
	if (!me) throw errors.unauthorized();
	const c = await communityBySlug(new Db(env.DB), slug);
	await env.DB.prepare('DELETE FROM community_blocks WHERE user_id = ? AND community_id = ?')
		.bind(me.id, c.id)
		.run();
	return { blocked: false };
}

export async function leaveCommunity(env: Env, me: SessionUser | null, slug: string) {
	if (!me) throw errors.unauthorized();
	const c = await communityBySlug(new Db(env.DB), slug);
	await env.DB.batch([
		env.DB.prepare('DELETE FROM community_members WHERE community_id = ? AND user_id = ?').bind(
			c.id,
			me.id
		),
		recount(env, c.id)
	]);
	// Leaving a community also leaves its group chats (7·M7).
	await departGroups(env, me.id, { communityId: c.id });
	return { joined: false };
}

export async function updateMembership(
	env: Env,
	me: SessionUser | null,
	slug: string,
	input: Record<string, unknown>
) {
	if (!me) throw errors.unauthorized();
	const db = new Db(env.DB);
	const c = await communityBySlug(db, slug);
	const level = input.notifyLevel;
	const muted = input.muted;
	if (level !== undefined && !NOTIFY_LEVELS.some((l) => l.id === level)) throw errors.badRequest();
	if (muted !== undefined && typeof muted !== 'boolean') throw errors.badRequest();
	// The member's own user flair: changed or cleared here (cleared only when it's optional).
	const setFlair = input.userFlairId !== undefined;
	const flair = setFlair ? await checkUserFlair(db, c.id, input.userFlairId) : null;
	const res = await env.DB.prepare(
		`UPDATE community_members SET notify_level = coalesce(?, notify_level), muted = coalesce(?, muted),
		        user_flair_id = CASE WHEN ? THEN ? ELSE user_flair_id END
		  WHERE community_id = ? AND user_id = ?`
	)
		.bind(
			level ?? null,
			muted === undefined ? null : muted ? 1 : 0,
			setFlair ? 1 : 0,
			flair,
			c.id,
			me.id
		)
		.run();
	if (!res.meta.changes) throw new ApiError(409, 'not_member', 'Join the community first.');
	return { notifyLevel: level, muted, ...(setFlair ? { userFlairId: flair } : {}) };
}

export type CreateInput = {
	name: string;
	slug: string;
	oneLiner: string;
	description: string;
	category: string;
	banner: { color: BannerColor; motif: string };
	rules: { title: string; text: string }[];
	flairs: string[];
	types: string[];
	mature: boolean;
	visibility: 'public' | 'private';
};

const bad = (code: string, message: string) => new ApiError(400, code, message);

export function parseCreate(raw: Record<string, unknown>): CreateInput {
	const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
	const name = str(raw.name).replace(/\s+/g, ' ');
	if ([...name].length < NAME_MIN || [...name].length > NAME_MAX)
		throw bad('name', `Names are ${NAME_MIN}–${NAME_MAX} characters.`);
	const slug = str(raw.slug).toLowerCase() || communitySlug(name);
	if (!/^[a-z0-9](?:[a-z0-9-]{1,19})[a-z0-9]$/.test(slug) || RESERVED_SLUGS.includes(slug))
		throw bad('slug', 'Use 3–21 lowercase letters, numbers or hyphens.');
	const oneLiner = str(raw.oneLiner);
	if (!oneLiner || [...oneLiner].length > ONE_LINER_MAX)
		throw bad('one_liner', `Add a one-liner of up to ${ONE_LINER_MAX} characters.`);
	const description = str(raw.description);
	if ([...description].length > DESCRIPTION_MAX)
		throw bad('description', `Descriptions are up to ${DESCRIPTION_MAX} characters.`);
	const category = str(raw.category);
	if (!COMMUNITY_CATEGORIES.some((c) => c.id === category))
		throw bad('category', 'Pick a category.');
	const b = (raw.banner ?? {}) as Record<string, unknown>;
	const color = str(b.color);
	const motif = str(b.motif);
	if (
		!(BANNER_COLORS as readonly string[]).includes(color) ||
		!(BANNER_MOTIFS as readonly string[]).includes(motif)
	)
		throw bad('banner', 'Pick a banner colour and motif.');
	const rules = (Array.isArray(raw.rules) ? raw.rules : []).map((r) => {
		const x = (r ?? {}) as Record<string, unknown>;
		return { title: str(x.title), text: str(x.text) };
	});
	if (rules.length > RULES_MAX) throw bad('rules', `Up to ${RULES_MAX} rules.`);
	if (rules.some((r) => !r.title || r.title.length > 100 || !r.text || r.text.length > 1000))
		throw bad('rules', 'Each rule needs a title (up to 100) and an explanation.');
	const flairs = Array.isArray(raw.flairs) ? raw.flairs.filter((f) => typeof f === 'string') : [];
	if (flairs.some((f) => !FLAIRS.some((x) => x.id === f))) throw bad('flairs', 'Unknown flair.');
	const types = Array.isArray(raw.types) ? raw.types.filter((t) => typeof t === 'string') : [];
	if (types.some((t) => !(POST_TYPES as readonly string[]).includes(t)))
		throw bad('types', 'Unknown post type.');
	return {
		name,
		slug,
		oneLiner,
		description,
		category,
		banner: { color: color as BannerColor, motif },
		rules,
		flairs: [...new Set(flairs as string[])],
		types: [...new Set(types as string[])],
		mature: raw.mature === true,
		visibility: raw.visibility === 'private' ? 'private' : 'public'
	};
}

export async function createCommunity(
	env: Env,
	request: Request,
	me: SessionUser | null,
	raw: Record<string, unknown>,
	now = Date.now()
) {
	const user = requireWriter(me);
	const db = new Db(env.DB);
	await enforceWriteLimit(env, user, now);
	const allowed = createEligibility(user, await ownedBy(db, user), now);
	if (!allowed.ok)
		throw allowed.retry
			? new ApiError(429, 'one_a_day', allowed.reason!)
			: new ApiError(403, 'not_eligible', allowed.reason!);
	const input = parseCreate(raw);
	if (input.mature && user.ageBand !== '18+')
		throw new ApiError(
			400,
			'mature_adults',
			'Only adults can create communities that allow Mature posts.'
		);
	// Checkpoint 12: the Moderator Agreement, required and recorded with its version.
	if (raw.moderatorAgreement !== true)
		throw new ApiError(428, 'agreement_required', 'Accept the Moderator Agreement to continue.');
	const taken = await db.first(
		'SELECT 1 FROM communities WHERE slug = ? OR name = ? COLLATE NOCASE',
		input.slug,
		input.name
	);
	if (taken) throw new ApiError(409, 'taken', 'That name or address is taken.');
	const id = ulid(now);
	await env.DB.batch([
		env.DB.prepare(
			`INSERT INTO communities (id, slug, name, one_liner, description, category, banner, owner_id, is_official,
			                          allow_mature, allowed_flairs, allowed_types, member_count, created_at, visibility)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, 1, ?, ?)`
		).bind(
			id,
			input.slug,
			input.name,
			input.oneLiner,
			input.description,
			input.category,
			JSON.stringify(input.banner),
			user.id,
			input.mature ? 1 : 0,
			JSON.stringify(input.flairs),
			JSON.stringify(input.types),
			now,
			input.visibility
		),
		env.DB.prepare(
			'INSERT INTO community_mods (community_id, user_id, is_owner, created_at) VALUES (?, ?, 1, ?)'
		).bind(id, user.id, now),
		env.DB.prepare(
			'INSERT INTO community_members (community_id, user_id, notify_level, created_at, rules_accepted_at) VALUES (?, ?, ?, ?, ?)'
		).bind(id, user.id, 'all', now, now),
		...defaultFlairStatements(env, id, now),
		...input.rules.map((r, i) =>
			env.DB.prepare(
				'INSERT INTO community_rules (id, community_id, position, title, text, created_at) VALUES (?, ?, ?, ?, ?, ?)'
			).bind(ulid(now + i + 1), id, i + 1, r.title, r.text, now)
		),
		await consentStatement(env, request, user.id, 'moderator_agreement', 'given', 'checkbox', now)
	]);
	return { id, slug: input.slug, url: `/c/${input.slug}` };
}
