// Builds beyond the post itself: build score, counters, Craft rank and Marks, owner controls,
// collaborators and the feedback queue (build-spec › Build page; blueprint › Build score).
import { ApiError, errors } from '../errors.ts';
import { buildScore, type RatingSums } from '../../shared/build-score.ts';
import {
	craftRank,
	EARLY_MEMBER_LIMIT,
	marksFor,
	QUEUE_COST,
	type MarkId
} from '../../shared/progression.ts';
import { notify } from '../notify/notify.ts';
import { isAdmin, type Actor } from '../permissions.ts';

export const BUILD_STATUSES = ['idea', 'wip', 'launched'] as const;
export const MAX_COLLABORATORS = 5;
export const MAX_FEATURED = 6;

const fail = (code: string, message: string, status = 400) => new ApiError(status, code, message);

/** Site-wide rating sums for the Bayesian prior, kept in `counters`. */
export async function siteRatings(env: Env): Promise<RatingSums> {
	const rows = await env.DB.prepare(
		"SELECT key, value FROM counters WHERE key IN ('rating_sum4', 'rating_n')"
	).all<{ key: string; value: number }>();
	const get = (k: string) => rows.results.find((r) => r.key === k)?.value ?? 0;
	return { sum4: get('rating_sum4'), n: get('rating_n') };
}

export function siteRatingStatements(env: Env, sum4Delta: number, nDelta: number) {
	const upsert = (key: string, d: number) =>
		env.DB.prepare(
			'INSERT INTO counters (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = value + excluded.value'
		).bind(key, d);
	return [upsert('rating_sum4', sum4Delta), upsert('rating_n', nDelta)];
}

/** Recalculates and stores one build's score from its votes and ratings. */
export async function recomputeBuildScore(env: Env, buildId: string): Promise<number> {
	const [row, site] = await Promise.all([
		env.DB.prepare(
			'SELECT b.rating_sum4, b.rating_count, p.score FROM builds b JOIN posts p ON p.id = b.post_id WHERE b.post_id = ?'
		)
			.bind(buildId)
			.first<{ rating_sum4: number; rating_count: number; score: number }>(),
		siteRatings(env)
	]);
	if (!row) return 0;
	const score = buildScore(
		{ upvotes: row.score, sum4: row.rating_sum4, n: row.rating_count },
		site
	);
	await env.DB.prepare('UPDATE builds SET build_score = ? WHERE post_id = ?')
		.bind(score, buildId)
		.run();
	return score;
}

/** Statement that moves a member's live-build counter (ships for Craft rank and Marks). */
export const buildCountStatement = (env: Env, userId: string, delta: number) =>
	env.DB.prepare('UPDATE users SET build_count = MAX(0, build_count + ?) WHERE id = ?').bind(
		delta,
		userId
	);

/**
 * Recalculates Craft rank and awards counter-based Marks. Marks, once earned, stay.
 * Returns the Marks newly awarded.
 */
export async function refreshProgress(
	env: Env,
	userId: string,
	now = Date.now()
): Promise<MarkId[]> {
	const u = await env.DB.prepare(
		'SELECT seq, build_count, feedback_helpful, craft_rank FROM users WHERE id = ?'
	)
		.bind(userId)
		.first<{ seq: number; build_count: number; feedback_helpful: number; craft_rank: string }>();
	if (!u) return [];
	const progress = { builds: u.build_count, helpful: u.feedback_helpful };
	const wanted = marksFor(progress);
	if (u.seq <= EARLY_MEMBER_LIMIT) wanted.push('early_member');
	const have = await env.DB.prepare('SELECT mark FROM marks WHERE user_id = ?')
		.bind(userId)
		.all<{ mark: MarkId }>();
	const owned = new Set(have.results.map((m) => m.mark));
	const fresh = wanted.filter((m) => !owned.has(m));
	const rank = craftRank(progress);
	const statements: D1PreparedStatement[] = fresh.map((m) =>
		env.DB.prepare('INSERT OR IGNORE INTO marks (user_id, mark, earned_at) VALUES (?, ?, ?)').bind(
			userId,
			m,
			now
		)
	);
	if (rank !== u.craft_rank)
		statements.push(
			env.DB.prepare('UPDATE users SET craft_rank = ? WHERE id = ?').bind(rank, userId)
		);
	if (statements.length) await env.DB.batch(statements);
	return fresh;
}

export type OwnBuild = {
	id: string;
	author_id: string;
	slug: string;
	status: string;
	listed: number;
	name: string;
	featured_order: number | null;
	queued_at: number | null;
	feedback_private: number;
};

export async function loadBuild(env: Env, id: string): Promise<OwnBuild> {
	if (!/^[0-9A-Z]{26}$/.test(id)) throw errors.notFound();
	const b = await env.DB.prepare(
		`SELECT p.id, p.author_id, p.slug, p.status, p.listed, b.name, b.featured_order, b.queued_at,
		        b.feedback_private
		   FROM builds b JOIN posts p ON p.id = b.post_id WHERE b.post_id = ?`
	)
		.bind(id)
		.first<OwnBuild>();
	if (!b || b.status === 'deleted' || b.status === 'removed') throw errors.notFound();
	return b;
}

async function loadOwnBuild(env: Env, me: Actor, id: string): Promise<OwnBuild> {
	const b = await loadBuild(env, id);
	if (b.author_id !== me.id) throw errors.forbidden('Only the builder can change this build.');
	return b;
}

export type BuildPatch = {
	status?: (typeof BUILD_STATUSES)[number];
	feedbackPrivate?: boolean;
	featured?: boolean;
};

export function parseBuildPatch(raw: Record<string, unknown>): BuildPatch {
	const out: BuildPatch = {};
	if ('status' in raw) {
		if (!BUILD_STATUSES.includes(raw.status as never)) throw fail('status', 'Pick a status.');
		out.status = raw.status as BuildPatch['status'];
	}
	if ('feedbackPrivate' in raw) {
		if (typeof raw.feedbackPrivate !== 'boolean') throw errors.badRequest();
		out.feedbackPrivate = raw.feedbackPrivate;
	}
	if ('featured' in raw) {
		if (typeof raw.featured !== 'boolean') throw errors.badRequest();
		out.featured = raw.featured;
	}
	if (!Object.keys(out).length) throw errors.badRequest();
	return out;
}

/** Owner bar: Change status, Pin to profile, Make feedback private. */
export async function patchBuild(env: Env, me: Actor, id: string, patch: BuildPatch) {
	const b = await loadOwnBuild(env, me, id);
	const statements: D1PreparedStatement[] = [];
	if (patch.status)
		statements.push(
			env.DB.prepare('UPDATE builds SET build_status = ? WHERE post_id = ?').bind(patch.status, id)
		);
	if (patch.feedbackPrivate !== undefined)
		statements.push(
			env.DB.prepare('UPDATE builds SET feedback_private = ? WHERE post_id = ?').bind(
				patch.feedbackPrivate ? 1 : 0,
				id
			)
		);
	if (patch.featured !== undefined && patch.featured !== (b.featured_order !== null)) {
		if (patch.featured) {
			const used = await env.DB.prepare(
				`SELECT b.featured_order FROM posts p INDEXED BY posts_author_created JOIN builds b ON b.post_id = p.id
				  WHERE p.author_id = ? AND p.type = 'build' AND b.featured_order IS NOT NULL LIMIT 7`
			)
				.bind(me.id)
				.all<{ featured_order: number }>();
			if (used.results.length >= MAX_FEATURED)
				throw fail('featured_full', `You can pin up to ${MAX_FEATURED} builds. Unpin one first.`);
			const next = Math.max(0, ...used.results.map((r) => r.featured_order)) + 1;
			const slot =
				next <= MAX_FEATURED ? next : firstFree(used.results.map((r) => r.featured_order));
			statements.push(
				env.DB.prepare('UPDATE builds SET featured_order = ? WHERE post_id = ?').bind(slot, id)
			);
		} else {
			statements.push(
				env.DB.prepare('UPDATE builds SET featured_order = NULL WHERE post_id = ?').bind(id)
			);
		}
	}
	if (statements.length) await env.DB.batch(statements);
	const after = await loadBuild(env, id);
	return {
		featured: after.featured_order !== null,
		feedbackPrivate: after.feedback_private === 1,
		status: patch.status
	};
}

function firstFree(used: number[]): number {
	for (let i = 1; i <= MAX_FEATURED; i++) if (!used.includes(i)) return i;
	return MAX_FEATURED;
}

/** Featured builds in a new order (drag to reorder on the profile). Only own builds. */
export async function setFeaturedOrder(env: Env, me: Actor, ids: unknown) {
	if (
		!Array.isArray(ids) ||
		ids.length > MAX_FEATURED ||
		!ids.every((x) => typeof x === 'string' && /^[0-9A-Z]{26}$/.test(x)) ||
		new Set(ids).size !== ids.length
	)
		throw fail('featured', `Pick up to ${MAX_FEATURED} of your builds.`);
	const own = ids.length
		? await env.DB.prepare(
				`SELECT id FROM posts WHERE id IN (${ids.map(() => '?').join(',')}) AND author_id = ? AND type = 'build' AND status = 'live'`
			)
				.bind(...ids, me.id)
				.all<{ id: string }>()
		: { results: [] };
	if (own.results.length !== ids.length) throw fail('featured', 'Only your own live builds.');
	const statements = [
		env.DB.prepare(
			`UPDATE builds SET featured_order = NULL WHERE featured_order IS NOT NULL AND post_id IN
			   (SELECT id FROM posts INDEXED BY posts_author_created WHERE author_id = ? AND type = 'build')`
		).bind(me.id),
		...(ids as string[]).map((id, i) =>
			env.DB.prepare('UPDATE builds SET featured_order = ? WHERE post_id = ?').bind(i + 1, id)
		)
	];
	await env.DB.batch(statements);
	return { featured: ids };
}

/** Request feedback: spends QUEUE_COST helpful reviews to put the build in "Needs feedback". */
export async function requestFeedback(env: Env, me: Actor, id: string, now = Date.now()) {
	const b = await loadOwnBuild(env, me, id);
	if (b.status !== 'live') throw fail('not_live', 'Only live builds can ask for feedback.');
	if (b.queued_at) return { queuedAt: b.queued_at, credits: null };
	const res = await env.DB.prepare(
		'UPDATE users SET queue_credits = queue_credits - ? WHERE id = ? AND queue_credits >= ?'
	)
		.bind(QUEUE_COST, me.id, QUEUE_COST)
		.run();
	if (!res.meta.changes)
		throw fail(
			'queue_credits',
			`Give ${QUEUE_COST} helpful full reviews to put a build in the feedback queue.`,
			403
		);
	await env.DB.prepare('UPDATE builds SET queued_at = ? WHERE post_id = ?').bind(now, id).run();
	return { queuedAt: now };
}

/** Flow 5: a new build enters the queue on its own when the author has credits to spend. */
export async function autoQueue(env: Env, userId: string, buildId: string, now = Date.now()) {
	const res = await env.DB.prepare(
		'UPDATE users SET queue_credits = queue_credits - ? WHERE id = ? AND queue_credits >= ?'
	)
		.bind(QUEUE_COST, userId, QUEUE_COST)
		.run();
	if (res.meta.changes)
		await env.DB.prepare('UPDATE builds SET queued_at = ? WHERE post_id = ?')
			.bind(now, buildId)
			.run();
}

// ───────────────────────────── Collaborators ─────────────────────────────

export async function addCollaborator(
	env: Env,
	me: Actor,
	buildId: string,
	handle: unknown,
	now = Date.now()
) {
	const b = await loadOwnBuild(env, me, buildId);
	if (typeof handle !== 'string' || !/^@?[A-Za-z0-9_]{3,30}$/.test(handle.trim()))
		throw fail('handle', 'Enter their @handle.');
	const u = await env.DB.prepare(
		"SELECT id, display_name FROM users WHERE handle = ? AND status = 'active'"
	)
		.bind(handle.trim().replace(/^@/, ''))
		.first<{ id: string; display_name: string }>();
	if (!u) throw fail('not_found', 'No member with that handle.', 404);
	if (u.id === me.id) throw fail('self', "You're already the builder.");
	const blocked = await env.DB.prepare(
		'SELECT 1 FROM blocks WHERE (user_id = ? AND blocked_id = ?) OR (user_id = ? AND blocked_id = ?)'
	)
		.bind(u.id, me.id, me.id, u.id)
		.first();
	if (blocked) throw fail('blocked', "You can't add this member.", 403);
	const current = await env.DB.prepare(
		'SELECT user_id FROM collaborators WHERE build_id = ? AND left_at IS NULL'
	)
		.bind(buildId)
		.all<{ user_id: string }>();
	if (current.results.some((r) => r.user_id === u.id))
		throw fail('exists', 'They are already on this build.', 409);
	if (current.results.length >= MAX_COLLABORATORS)
		throw fail('too_many', `Up to ${MAX_COLLABORATORS} collaborators per build.`);
	await env.DB.prepare(
		`INSERT INTO collaborators (build_id, user_id, confirmed, created_at) VALUES (?, ?, 0, ?)
		 ON CONFLICT (build_id, user_id) DO UPDATE SET confirmed = 0, left_at = NULL, created_at = excluded.created_at`
	)
		.bind(buildId, u.id, now)
		.run();
	await notify(env, {
		userId: u.id,
		type: 'collab_invite',
		actorId: me.id,
		target: `post:${buildId}`,
		text: `${me.displayName} added you as a collaborator on ${b.name}`,
		url: `/b/${buildId}/${b.slug}`
	}).catch(() => {});
	return { userId: u.id, confirmed: false };
}

/** The invited member confirms (or declines) before their name shows on the build. */
export async function confirmCollaborator(env: Env, me: Actor, buildId: string, accept: unknown) {
	if (typeof accept !== 'boolean') throw errors.badRequest();
	await loadBuild(env, buildId);
	const row = await env.DB.prepare(
		'SELECT confirmed FROM collaborators WHERE build_id = ? AND user_id = ? AND left_at IS NULL'
	)
		.bind(buildId, me.id)
		.first<{ confirmed: number }>();
	if (!row) throw errors.notFound();
	if (accept)
		await env.DB.prepare(
			'UPDATE collaborators SET confirmed = 1 WHERE build_id = ? AND user_id = ?'
		)
			.bind(buildId, me.id)
			.run();
	else
		await env.DB.prepare('DELETE FROM collaborators WHERE build_id = ? AND user_id = ?')
			.bind(buildId, me.id)
			.run();
	return { confirmed: accept };
}

/** The builder removes someone, or a collaborator leaves. */
export async function removeCollaborator(
	env: Env,
	me: Actor,
	buildId: string,
	userId: string,
	now = Date.now()
) {
	const b = await loadBuild(env, buildId);
	if (b.author_id !== me.id && userId !== me.id && !isAdmin(me)) throw errors.forbidden();
	await env.DB.prepare(
		'UPDATE collaborators SET left_at = ?, confirmed = 0 WHERE build_id = ? AND user_id = ? AND left_at IS NULL'
	)
		.bind(now, buildId, userId)
		.run();
	return { removed: true };
}

export async function isConfirmedCollaborator(env: Env, buildId: string, userId: string) {
	return !!(await env.DB.prepare(
		'SELECT 1 FROM collaborators WHERE build_id = ? AND user_id = ? AND confirmed = 1 AND left_at IS NULL'
	)
		.bind(buildId, userId)
		.first());
}

/** Records posts that link to a Cleed build, for the build page's Discussion list. */
export function buildMentionId(link: string | null, origin: string): string | null {
	if (!link) return null;
	try {
		const u = new URL(link);
		if (u.origin !== origin) return null;
		return /^\/b\/([0-9A-Z]{26})(\/|$)/.exec(u.pathname)?.[1] ?? null;
	} catch {
		return null;
	}
}
