// Votes and karma (blueprint › Formulas; build-spec › Permissions › Downvote rules).
// vote weight = 1 + log10(voter karma + 1), stored with the vote.
// Server-enforced: upvote-only on builds, Show & Tell and Devlog; 50+ karma to downvote;
// a newcomer's first 3 posts can't be downvoted; Ask downvotes need a reason;
// at most 3 downvotes per author per voter per 7 days.
// Karma (approved values): +1 per upvote received, −1 per downvote received; self-votes and votes
// from accounts under 24 h earn nothing; upvotes add at most 50 karma per day; never below 0.
import { ApiError, errors } from '../errors.ts';
import { canDownvote, canSeeMature, type Actor } from '../permissions.ts';
import { ulid } from '../../shared/ulid.ts';
import { ASK_DOWNVOTE_REASONS } from '../../shared/catalog.ts';
import { notify } from '../notify/notify.ts';
import { recomputeBuildScore } from './builds.ts';
import { Db } from '../db.ts';
import { canSeePostCommunity } from './private-communities.ts';

export const DOWNVOTES_PER_AUTHOR_PER_WEEK = 3;
export const UPVOTE_KARMA_DAILY_CAP = 50;
const WEEK_MS = 7 * 86_400_000;
const DAY_MS = 86_400_000;
const UPVOTE_ONLY_FLAIRS = new Set(['show_and_tell', 'devlog']);

export function voteWeight(karma: number): number {
	return 1 + Math.log10(Math.max(0, karma) + 1);
}

export type VoteTarget = { type: 'post' | 'comment'; id: string };
type TargetRow = {
	author_id: string | null;
	status: string;
	post_type: string | null;
	flair: string | null;
	newcomer: number;
	post_id: string;
	slug: string;
	community_id: string | null;
	is_mature: number;
	repost: number;
};

const istDay = (now: number) => new Date(now + 330 * 60_000).toISOString().slice(0, 10);

async function loadTarget(env: Env, t: VoteTarget): Promise<TargetRow> {
	const row =
		t.type === 'post'
			? await env.DB.prepare(
					'SELECT author_id, status, type AS post_type, flair, newcomer, id AS post_id, slug, community_id, is_mature, repost FROM posts WHERE id = ?'
				)
					.bind(t.id)
					.first<TargetRow>()
			: await env.DB.prepare(
					`SELECT c.author_id, c.status, NULL AS post_type, NULL AS flair, 0 AS newcomer, c.post_id, p.slug, p.community_id,
					        p.is_mature, 0 AS repost
					   FROM comments c JOIN posts p ON p.id = c.post_id WHERE c.id = ?`
				)
					.bind(t.id)
					.first<TargetRow>();
	if (!row || row.status !== 'live' || !row.author_id) throw errors.notFound();
	return row;
}

export async function castVote(
	env: Env,
	me: Actor,
	target: VoteTarget,
	value: 1 | -1 | 0,
	reason: string | null,
	now = Date.now(),
	retried = false
): Promise<{ score: number; myVote: 1 | -1 | 0 }> {
	const t = await loadTarget(env, target);
	if (!(await canSeePostCommunity(new Db(env.DB), me, t.community_id))) throw errors.notFound();
	// Mature posts only for those who can see them; a plain repost (or news share) has no
	// content of its own to vote on (L9, L18).
	if (t.is_mature && !canSeeMature(me)) throw errors.notFound();
	if (t.repost) throw new ApiError(400, 'repost', 'Vote on the original post instead.');
	const authorId = t.author_id!;
	if (
		authorId !== me.id &&
		(await env.DB.prepare(
			'SELECT 1 FROM blocks WHERE (user_id = ?1 AND blocked_id = ?2) OR (user_id = ?2 AND blocked_id = ?1) LIMIT 1'
		)
			.bind(me.id, authorId)
			.first())
	)
		throw new ApiError(403, 'blocked', 'You can’t vote on this.');
	const existing = await env.DB.prepare(
		'SELECT value, weight FROM votes WHERE user_id = ? AND target_type = ? AND target_id = ?'
	)
		.bind(me.id, target.type, target.id)
		.first<{ value: 1 | -1; weight: number }>();

	if (value === -1 && existing?.value !== -1) {
		if (
			target.type === 'post' &&
			(t.post_type === 'build' || UPVOTE_ONLY_FLAIRS.has(t.flair ?? ''))
		) {
			throw new ApiError(
				403,
				'upvote_only',
				'Builds, Show & Tell and Devlogs can only be upvoted.'
			);
		}
		if (t.newcomer)
			throw new ApiError(403, 'newcomer', "A newcomer's first 3 posts can't be downvoted.");
		if (!canDownvote(me)) throw new ApiError(403, 'karma', 'Downvoting unlocks at 50 karma.');
		if (target.type === 'post' && t.flair === 'ask') {
			if (!reason || !ASK_DOWNVOTE_REASONS.some((r) => r.id === reason)) {
				throw new ApiError(400, 'reason_required', 'Pick a reason to downvote a question.');
			}
		}
		const recent = await env.DB.prepare(
			'SELECT count(*) AS c FROM votes WHERE target_author_id = ? AND user_id = ? AND created_at > ? AND value = -1'
		)
			.bind(authorId, me.id, now - WEEK_MS)
			.first<{ c: number }>();
		if ((recent?.c ?? 0) >= DOWNVOTES_PER_AUTHOR_PER_WEEK) {
			throw new ApiError(429, 'downvote_limit', "You've downvoted this member 3 times this week.");
		}
	}
	if (value !== -1) reason = null;
	if (value === -1 && existing?.value === -1) reason = null; // unchanged vote keeps its reason

	const weight = voteWeight(me.karma);
	const oldPart = existing ? existing.value * existing.weight : 0;
	const newPart =
		value === 0 ? 0 : existing?.value === value ? existing.weight * value : value * weight;
	const scoreDelta = newPart - oldPart;

	const statements: D1PreparedStatement[] = [];
	if (value === 0) {
		if (existing)
			statements.push(
				env.DB.prepare(
					'DELETE FROM votes WHERE user_id = ? AND target_type = ? AND target_id = ?'
				).bind(me.id, target.type, target.id)
			);
	} else if (!existing) {
		statements.push(
			env.DB.prepare(
				'INSERT INTO votes (user_id, target_type, target_id, target_author_id, value, weight, reason, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
			).bind(me.id, target.type, target.id, authorId, value, weight, reason, now)
		);
	} else if (existing.value !== value) {
		statements.push(
			env.DB.prepare(
				'UPDATE votes SET value = ?, weight = ?, reason = ?, created_at = ? WHERE user_id = ? AND target_type = ? AND target_id = ?'
			).bind(value, weight, reason, now, me.id, target.type, target.id)
		);
	}
	if (scoreDelta !== 0) {
		statements.push(
			env.DB.prepare(
				`UPDATE ${target.type === 'post' ? 'posts' : 'comments'} SET score = score + ? WHERE id = ?`
			).bind(scoreDelta, target.id)
		);
	}

	// Karma for the author: compare what this voter's vote has earned so far with what it should earn now.
	const source = `${target.type}:${target.id}`;
	const earnsKarma = authorId !== me.id && now - me.createdAt >= DAY_MS;
	if (earnsKarma) {
		const net = await env.DB.prepare(
			'SELECT COALESCE(SUM(delta), 0) AS n FROM karma_events WHERE source = ? AND actor_id = ?'
		)
			.bind(source, me.id)
			.first<{ n: number }>();
		let desired: number = value;
		const capKey = `karma_up:${authorId}:${istDay(now)}`;
		if (value === 1 && (net?.n ?? 0) < 1) {
			const used = await env.DB.prepare('SELECT value FROM counters WHERE key = ?')
				.bind(capKey)
				.first<{ value: number }>();
			if ((used?.value ?? 0) >= UPVOTE_KARMA_DAILY_CAP) desired = 0;
		}
		const delta = desired - (net?.n ?? 0);
		if (delta !== 0) {
			statements.push(
				env.DB.prepare(
					'INSERT INTO karma_events (id, user_id, delta, reason, source, actor_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
				).bind(
					ulid(now),
					authorId,
					delta,
					value === 1 ? 'upvote' : value === -1 ? 'downvote' : 'vote_removed',
					source,
					me.id,
					now
				),
				env.DB.prepare('UPDATE users SET karma = MAX(0, karma + ?) WHERE id = ?').bind(
					delta,
					authorId
				)
			);
			if (value === 1 && delta > 0) {
				statements.push(
					env.DB.prepare(
						'INSERT INTO counters (key, value) VALUES (?, 1) ON CONFLICT (key) DO UPDATE SET value = value + 1'
					).bind(capKey)
				);
			}
		}
	}
	if (statements.length) {
		try {
			await env.DB.batch(statements);
		} catch (e) {
			// A double-click raced this vote in: the other request already counted it. Run once
			// more against the stored vote instead of failing with a 500 (L18).
			if (!retried && /UNIQUE constraint failed: votes/.test(String(e)))
				return castVote(env, me, target, value, reason, now, true);
			throw e;
		}
	}

	if (scoreDelta !== 0 && t.post_type === 'build') await recomputeBuildScore(env, target.id);

	const after = await env.DB.prepare(
		`SELECT score FROM ${target.type === 'post' ? 'posts' : 'comments'} WHERE id = ?`
	)
		.bind(target.id)
		.first<{ score: number }>();

	if (value === 1 && existing?.value !== 1 && authorId !== me.id) {
		const url = `/p/${t.post_id}/${t.slug}${target.type === 'comment' ? `#c-${target.id}` : ''}`;
		await notify(env, {
			userId: authorId,
			type: 'upvote',
			actorId: me.id,
			target: source,
			groupKey: `upvote:${source}`,
			text:
				target.type === 'post'
					? `${me.displayName} upvoted your post`
					: `${me.displayName} upvoted your comment`,
			url
		}).catch(() => {});
	}
	return { score: after?.score ?? 0, myVote: value };
}
