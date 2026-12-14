// Structured feedback on builds (build-spec › Feedback form; Key user flow 6).
// Quick feedback is four 1–5 ratings and "Would you use it?"; a full review adds "What works"
// and "What I'd change" (40+ characters each). One review per person per build, editable for
// 7 days. Only full reviews marked Helpful earn karma and queue credits.
import type { Db } from '../db.ts';
import type { SessionUser } from '../auth/session.ts';
import { ApiError, errors } from '../errors.ts';
import { ulid } from '../../shared/ulid.ts';
import { canSeeMature, isAdmin, masksSwears, type Actor } from '../permissions.ts';
import { maskText } from './swears.ts';
import { notify } from '../notify/notify.ts';
import {
	FEEDBACK_EDIT_MS,
	HELPFUL_KARMA,
	HELPFUL_UNDO_MS,
	QUEUE_FULL_REVIEWS
} from '../../shared/progression.ts';
import {
	isConfirmedCollaborator,
	loadBuild,
	recomputeBuildScore,
	refreshProgress,
	siteRatingStatements
} from './builds.ts';

export const REVIEW_MIN = 40;
export const REVIEW_MAX = 2000;
export const REPLY_MAX = 1000;
export const WOULD_USE = ['yes', 'maybe', 'no'] as const;
export type WouldUse = (typeof WOULD_USE)[number];
export const FEEDBACK_SORTS = ['helpful', 'newest', 'lowest'] as const;
export type FeedbackSort = (typeof FEEDBACK_SORTS)[number];
const PAGE = 25;

export type FeedbackInput = {
	idea: number;
	design: number;
	execution: number;
	usefulness: number;
	wouldUse: WouldUse;
	works: string | null;
	change: string | null;
	screenshotKey: string | null;
};

const fail = (code: string, message: string, status = 400) => new ApiError(status, code, message);
const rating = (v: unknown, name: string) => {
	if (typeof v !== 'number' || !Number.isInteger(v) || v < 1 || v > 5)
		throw fail('rating', `Rate ${name} from 1 to 5.`);
	return v;
};
const text = (v: unknown) =>
	typeof v === 'string' && v.trim() ? v.replace(/\r\n/g, '\n').trim() : null;

export function parseFeedback(
	raw: Record<string, unknown>,
	uploadsEnabled: boolean
): FeedbackInput {
	const input: FeedbackInput = {
		idea: rating(raw.idea, 'Idea'),
		design: rating(raw.design, 'Design'),
		execution: rating(raw.execution, 'Execution'),
		usefulness: rating(raw.usefulness, 'Usefulness'),
		wouldUse: WOULD_USE.includes(raw.wouldUse as WouldUse)
			? (raw.wouldUse as WouldUse)
			: (() => {
					throw fail('would_use', 'Pick Yes, Maybe or No.');
				})(),
		works: text(raw.works),
		change: text(raw.change),
		screenshotKey: null
	};
	if (input.works || input.change) {
		for (const [field, label] of [
			['works', 'What works'],
			['change', "What I'd change"]
		] as const) {
			const v = input[field];
			const n = v ? [...v].length : 0;
			if (n < REVIEW_MIN) throw fail(field, `${label} needs at least ${REVIEW_MIN} characters.`);
			if (n > REVIEW_MAX) throw fail(field, `${label} is up to ${REVIEW_MAX} characters.`);
		}
		if (raw.screenshotKey !== undefined && raw.screenshotKey !== null) {
			if (!uploadsEnabled) throw fail('uploads_disabled', 'Image uploads are off for now.', 503);
			if (typeof raw.screenshotKey !== 'string' || !/^[0-9a-f]{64}$/.test(raw.screenshotKey))
				throw fail('screenshot', 'That image could not be found.');
			input.screenshotKey = raw.screenshotKey;
		}
	}
	return input;
}

/**
 * Takes a build out of "Needs feedback" once it has QUEUE_FULL_REVIEWS full reviews given (or
 * upgraded to full) since it was queued; earlier reviews don't count toward a new queue spend.
 */
const dequeueStatement = (env: Env, buildId: string) =>
	env.DB.prepare(
		`UPDATE builds SET queued_at = NULL WHERE post_id = ?1 AND queued_at IS NOT NULL AND (
		   SELECT count(*) FROM feedback INDEXED BY feedback_build_created
		    WHERE build_id = ?1 AND is_full = 1 AND max(created_at, coalesce(edited_at, 0)) >= builds.queued_at
		 ) >= ?2`
	).bind(buildId, QUEUE_FULL_REVIEWS);

const isFull = (f: { works: string | null; change: string | null }) => !!(f.works && f.change);
const sum4 = (f: Pick<FeedbackInput, 'idea' | 'design' | 'execution' | 'usefulness'>) =>
	f.idea + f.design + f.execution + f.usefulness;

/** Statement adding (sign 1) or removing (sign -1) one review from a build's aggregates. */
function aggregateStatement(env: Env, buildId: string, f: FeedbackInput, sign: 1 | -1) {
	return env.DB.prepare(
		`UPDATE builds SET rating_sum4 = rating_sum4 + ?, rating_count = rating_count + ?,
		        idea_sum = idea_sum + ?, design_sum = design_sum + ?, execution_sum = execution_sum + ?,
		        usefulness_sum = usefulness_sum + ?, would_yes = would_yes + ?, would_maybe = would_maybe + ?,
		        would_no = would_no + ?, full_count = full_count + ?, feedback_count = feedback_count + ?
		  WHERE post_id = ?`
	).bind(
		sign * sum4(f),
		sign,
		sign * f.idea,
		sign * f.design,
		sign * f.execution,
		sign * f.usefulness,
		f.wouldUse === 'yes' ? sign : 0,
		f.wouldUse === 'maybe' ? sign : 0,
		f.wouldUse === 'no' ? sign : 0,
		isFull(f) ? sign : 0,
		sign,
		buildId
	);
}

async function checkScreenshot(env: Env, key: string | null) {
	if (!key) return;
	const m = await env.DB.prepare("SELECT 1 FROM media WHERE sha256 = ? AND scope = 'public'")
		.bind(key)
		.first();
	if (!m) throw fail('screenshot', 'That image could not be found.');
}

export async function createFeedback(
	env: Env,
	me: Actor,
	buildId: string,
	input: FeedbackInput,
	now = Date.now()
) {
	const b = await loadBuild(env, buildId);
	if (b.status !== 'live') throw errors.notFound();
	if (b.author_id === me.id) throw fail('own_build', "You can't review your own build.", 403);
	if (await isConfirmedCollaborator(env, buildId, me.id))
		throw fail('collaborator', "You can't review a build you work on.", 403);
	const existing = await env.DB.prepare(
		'SELECT id FROM feedback WHERE build_id = ? AND reviewer_id = ?'
	)
		.bind(buildId, me.id)
		.first<{ id: string }>();
	if (existing)
		throw fail('already_reviewed', "You've already reviewed this build. You can edit it.", 409);
	await checkScreenshot(env, input.screenshotKey);
	const version = await env.DB.prepare(
		'SELECT COALESCE(edited_at, created_at) AS v, (SELECT full_count FROM builds WHERE post_id = ?) AS full FROM posts WHERE id = ?'
	)
		.bind(buildId, buildId)
		.first<{ v: number; full: number }>();

	const id = ulid(now);
	const statements: D1PreparedStatement[] = [
		env.DB.prepare(
			`INSERT INTO feedback (id, build_id, reviewer_id, idea, design, execution, usefulness, would_use,
			                       works, change, screenshot_key, is_full, build_version_at, created_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
		).bind(
			id,
			buildId,
			me.id,
			input.idea,
			input.design,
			input.execution,
			input.usefulness,
			input.wouldUse,
			input.works,
			input.change,
			input.screenshotKey,
			isFull(input) ? 1 : 0,
			version?.v ?? now,
			now
		),
		aggregateStatement(env, buildId, input, 1),
		...siteRatingStatements(env, sum4(input), 1),
		env.DB.prepare('UPDATE users SET feedback_given = feedback_given + 1 WHERE id = ?').bind(me.id)
	];
	if (isFull(input)) statements.push(dequeueStatement(env, buildId));
	if (input.screenshotKey)
		statements.push(
			env.DB.prepare('UPDATE media SET ref_count = ref_count + 1 WHERE sha256 = ?').bind(
				input.screenshotKey
			)
		);
	await env.DB.batch(statements);
	await recomputeBuildScore(env, buildId);
	await notify(env, {
		userId: b.author_id,
		type: 'feedback',
		actorId: me.id,
		target: `post:${buildId}`,
		text: `${me.displayName} left feedback on ${b.name}`,
		url: `/b/${buildId}/${b.slug}/feedback#f-${id}`
	}).catch(() => {});
	return { id, isFull: isFull(input) };
}

type FeedbackRow = {
	id: string;
	build_id: string;
	reviewer_id: string;
	idea: number;
	design: number;
	execution: number;
	usefulness: number;
	would_use: WouldUse;
	works: string | null;
	change: string | null;
	screenshot_key: string | null;
	is_full: number;
	helpful_at: number | null;
	author_reply: string | null;
	build_version_at: number | null;
	edited_at: number | null;
	created_at: number;
};

async function loadFeedback(env: Env, id: string) {
	if (!/^[0-9A-Z]{26}$/.test(id)) throw errors.notFound();
	const f = await env.DB.prepare('SELECT * FROM feedback WHERE id = ?')
		.bind(id)
		.first<FeedbackRow>();
	if (!f) throw errors.notFound();
	return f;
}

const asInput = (f: FeedbackRow): FeedbackInput => ({
	idea: f.idea,
	design: f.design,
	execution: f.execution,
	usefulness: f.usefulness,
	wouldUse: f.would_use,
	works: f.works,
	change: f.change,
	screenshotKey: f.screenshot_key
});

/** Reviewers edit their own review within 7 days. A review marked Helpful stays a full review. */
export async function editFeedback(
	env: Env,
	me: Actor,
	id: string,
	input: FeedbackInput,
	now = Date.now()
) {
	const f = await loadFeedback(env, id);
	if (f.reviewer_id !== me.id) throw errors.forbidden('Only the reviewer can edit this.');
	if (now - f.created_at > FEEDBACK_EDIT_MS)
		throw fail('edit_window', 'Reviews can be edited for 7 days.', 403);
	if (f.helpful_at && !isFull(input))
		throw fail('keep_full', 'This review was marked helpful, so it stays a full review.');
	await checkScreenshot(env, input.screenshotKey);
	const old = asInput(f);
	const b = await loadBuild(env, f.build_id);
	await env.DB.batch([
		env.DB.prepare(
			`UPDATE feedback SET idea = ?, design = ?, execution = ?, usefulness = ?, would_use = ?, works = ?,
			        change = ?, screenshot_key = ?, is_full = ?, edited_at = ? WHERE id = ?`
		).bind(
			input.idea,
			input.design,
			input.execution,
			input.usefulness,
			input.wouldUse,
			input.works,
			input.change,
			input.screenshotKey,
			isFull(input) ? 1 : 0,
			now,
			id
		),
		aggregateStatement(env, f.build_id, old, -1),
		aggregateStatement(env, f.build_id, input, 1),
		...siteRatingStatements(env, sum4(input) - sum4(old), 0),
		// Upgrading to a full review counts toward the queue, like a new full review.
		...(isFull(input) ? [dequeueStatement(env, f.build_id)] : [])
	]);
	await recomputeBuildScore(env, b.id);
	return { id, isFull: isFull(input) };
}

/** The build's author marks a review Helpful (undo within 24 h). Full reviews earn the reviewer
 *  karma, a queue credit and progress toward Marks; quick feedback is thanked but earns nothing. */
export async function markHelpful(env: Env, me: Actor, id: string, on: unknown, now = Date.now()) {
	if (typeof on !== 'boolean') throw errors.badRequest();
	const f = await loadFeedback(env, id);
	const b = await loadBuild(env, f.build_id);
	if (b.author_id !== me.id) throw errors.forbidden('Only the builder can mark feedback helpful.');
	if (on === !!f.helpful_at) return { helpful: on };
	if (!on && f.helpful_at && now - f.helpful_at > HELPFUL_UNDO_MS)
		throw fail('helpful_locked', "Helpful can't be undone after 24 hours.", 403);
	const full = f.is_full === 1;
	const sign = on ? 1 : -1;
	const statements: D1PreparedStatement[] = [
		env.DB.prepare('UPDATE feedback SET helpful_at = ? WHERE id = ?').bind(on ? now : null, id)
	];
	if (full) {
		statements.push(
			env.DB.prepare(
				`UPDATE users SET feedback_helpful = MAX(0, feedback_helpful + ?), queue_credits = MAX(0, queue_credits + ?),
				        karma = MAX(0, karma + ?) WHERE id = ?`
			).bind(sign, sign, sign * HELPFUL_KARMA, f.reviewer_id),
			env.DB.prepare(
				'INSERT INTO karma_events (id, user_id, delta, reason, source, actor_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
			).bind(
				ulid(now),
				f.reviewer_id,
				sign * HELPFUL_KARMA,
				'helpful_feedback',
				`feedback:${id}`,
				me.id,
				now
			)
		);
	}
	await env.DB.batch(statements);
	if (full) await refreshProgress(env, f.reviewer_id, now);
	if (on)
		await notify(env, {
			userId: f.reviewer_id,
			type: 'helpful',
			actorId: me.id,
			target: `post:${b.id}`,
			text: `${me.displayName} marked your feedback helpful`,
			url: `/b/${b.id}/${b.slug}/feedback#f-${id}`
		}).catch(() => {});
	return { helpful: on, counts: full };
}

/** One public reply from the builder per review. */
export async function replyToFeedback(env: Env, me: Actor, id: string, body: unknown) {
	const f = await loadFeedback(env, id);
	const b = await loadBuild(env, f.build_id);
	if (b.author_id !== me.id) throw errors.forbidden('Only the builder can reply.');
	if (f.author_reply) throw fail('replied', 'You already replied to this review.', 409);
	const reply = text(body);
	if (!reply) throw fail('body_required', 'Write something first.');
	if ([...reply].length > REPLY_MAX)
		throw fail('body_too_long', `Replies are up to ${REPLY_MAX} characters.`);
	await env.DB.prepare('UPDATE feedback SET author_reply = ? WHERE id = ?').bind(reply, id).run();
	return { reply };
}

// ───────────────────────────── Reading ─────────────────────────────

export type FeedbackItem = {
	id: string;
	reviewer: { id: string; handle: string; name: string } | null;
	ratings: { idea: number; design: number; execution: number; usefulness: number };
	average: number;
	wouldUse: WouldUse;
	isFull: boolean;
	works: string | null;
	change: string | null;
	screenshotKey: string | null;
	helpful: boolean;
	helpfulLocked: boolean;
	reply: string | null;
	createdAt: number;
	editedAt: number | null;
	earlierVersion: boolean;
	mine: boolean;
	canEdit: boolean;
};

export type FeedbackSummary = {
	count: number;
	fullCount: number;
	averages: { idea: number; design: number; execution: number; usefulness: number } | null;
	wouldUse: { yes: number; maybe: number; no: number };
	private: boolean;
	/** Others see only the count while feedback is private. */
	visible: boolean;
	buildScore: number;
};

export async function feedbackSummary(
	db: Db,
	me: SessionUser | null,
	buildId: string,
	authorId: string
): Promise<FeedbackSummary> {
	const b = await db.first<{
		feedback_count: number;
		full_count: number;
		rating_count: number;
		idea_sum: number;
		design_sum: number;
		execution_sum: number;
		usefulness_sum: number;
		would_yes: number;
		would_maybe: number;
		would_no: number;
		feedback_private: number;
		build_score: number;
	}>(
		`SELECT feedback_count, full_count, rating_count, idea_sum, design_sum, execution_sum, usefulness_sum,
		        would_yes, would_maybe, would_no, feedback_private, build_score FROM builds WHERE post_id = ?`,
		buildId
	);
	if (!b) throw errors.notFound();
	const visible = !b.feedback_private || (!!me && (me.id === authorId || isAdmin(me)));
	const n = b.rating_count;
	const avg = (s: number) => Math.round((s / n) * 10) / 10;
	return {
		count: b.feedback_count,
		fullCount: b.full_count,
		averages:
			visible && n
				? {
						idea: avg(b.idea_sum),
						design: avg(b.design_sum),
						execution: avg(b.execution_sum),
						usefulness: avg(b.usefulness_sum)
					}
				: null,
		wouldUse: visible
			? { yes: b.would_yes, maybe: b.would_maybe, no: b.would_no }
			: { yes: 0, maybe: 0, no: 0 },
		private: b.feedback_private === 1,
		visible,
		buildScore: Math.round(b.build_score * 10) / 10
	};
}

type Cursor = { k: number; t: number; id: string };
const encode = (c: Cursor) => btoa(JSON.stringify(c)).replace(/=+$/, '');
function decode(s: string | null): Cursor | null {
	if (!s || s.length > 200) return null;
	try {
		const c = JSON.parse(atob(s)) as Cursor;
		return typeof c.k === 'number' && typeof c.t === 'number' && typeof c.id === 'string'
			? c
			: null;
	} catch {
		return null;
	}
}

/** All feedback for a build, keyset-paged. Private feedback shows only the viewer's own review
 *  to anyone but the builder and admins. */
export async function listFeedback(
	db: Db,
	me: SessionUser | null,
	buildId: string,
	opts: { sort: FeedbackSort; rating: number | null; cursor: string | null },
	now = Date.now()
) {
	const b = await db.first<{
		author_id: string;
		feedback_private: number;
		status: string;
		edited_at: number | null;
		is_mature: number;
	}>(
		'SELECT p.author_id, b.feedback_private, p.status, p.edited_at, p.is_mature FROM builds b JOIN posts p ON p.id = b.post_id WHERE b.post_id = ?',
		buildId
	);
	if (!b || (b.status !== 'live' && !(me && (me.id === b.author_id || isAdmin(me)))))
		throw errors.notFound();
	const isAuthor = !!me && me.id === b.author_id;
	if (b.is_mature && (me?.ageBand !== '18+' || (!canSeeMature(me) && !isAuthor)))
		throw errors.notFound();
	const seeAll = !b.feedback_private || isAuthor || (!!me && isAdmin(me));
	const cur = decode(opts.cursor);
	const keyExpr =
		opts.sort === 'helpful'
			? 'COALESCE(f.helpful_at, 0)'
			: opts.sort === 'lowest'
				? '(f.idea + f.design + f.execution + f.usefulness)'
				: '0';
	// helpful/newest: key DESC then newest; lowest: key ASC then newest.
	const keyDir = opts.sort === 'lowest' ? 'ASC' : 'DESC';
	const where = ['f.build_id = ?'];
	const params: unknown[] = [buildId];
	if (!seeAll) {
		if (!me) return { items: [], nextCursor: null, hidden: true };
		where.push('f.reviewer_id = ?');
		params.push(me.id);
	}
	if (opts.rating) {
		where.push('(f.idea + f.design + f.execution + f.usefulness) BETWEEN ? AND ?');
		params.push(4 * opts.rating - 2, 4 * opts.rating + 1);
	}
	if (cur) {
		const op = keyDir === 'ASC' ? '>' : '<';
		where.push(
			`(${keyExpr} ${op} ? OR (${keyExpr} = ? AND (f.created_at < ? OR (f.created_at = ? AND f.id < ?))))`
		);
		params.push(cur.k, cur.k, cur.t, cur.t, cur.id);
	}
	const rows = await db.all<
		FeedbackRow & {
			handle: string | null;
			display_name: string | null;
			author_status: string | null;
			k: number;
		}
	>(
		`SELECT f.*, ${keyExpr} AS k, u.handle, u.display_name, u.status AS author_status
		   FROM feedback f LEFT JOIN users u ON u.id = f.reviewer_id
		  WHERE ${where.join(' AND ')}
		  ORDER BY ${keyExpr} ${keyDir}, f.created_at DESC, f.id DESC LIMIT ?`,
		...params,
		PAGE + 1
	);
	const mask = masksSwears(me);
	const m = (s: string | null) => (s && mask ? maskText(s) : s);
	const page = rows.slice(0, PAGE);
	const last = page.at(-1);
	return {
		items: page.map((f) => toItem(f, me, isAuthor, m, now, b.edited_at)),
		nextCursor:
			rows.length > PAGE && last ? encode({ k: last.k, t: last.created_at, id: last.id }) : null,
		hidden: !seeAll
	};
}

function toItem(
	f: FeedbackRow & {
		handle: string | null;
		display_name: string | null;
		author_status: string | null;
	},
	me: SessionUser | null,
	isAuthor: boolean,
	m: (s: string | null) => string | null,
	now: number,
	buildEditedAt: number | null
): FeedbackItem {
	const mine = !!me && me.id === f.reviewer_id;
	const suspended = f.author_status === 'banned';
	return {
		id: f.id,
		reviewer: f.handle
			? {
					id: f.reviewer_id,
					handle: suspended ? '' : f.handle,
					name: suspended ? '[suspended]' : (f.display_name ?? '')
				}
			: null,
		ratings: { idea: f.idea, design: f.design, execution: f.execution, usefulness: f.usefulness },
		average: Math.round(((f.idea + f.design + f.execution + f.usefulness) / 4) * 10) / 10,
		wouldUse: f.would_use,
		isFull: f.is_full === 1,
		works: m(f.works),
		change: m(f.change),
		screenshotKey: f.screenshot_key,
		helpful: !!f.helpful_at,
		helpfulLocked: !!f.helpful_at && now - f.helpful_at > HELPFUL_UNDO_MS,
		reply: m(f.author_reply),
		createdAt: f.created_at,
		editedAt: f.edited_at,
		earlierVersion: !!buildEditedAt && (f.build_version_at ?? 0) < buildEditedAt,
		mine,
		canEdit: mine && now - f.created_at <= FEEDBACK_EDIT_MS && !isAuthor
	};
}

/** The viewer's own review of a build, for the "Edit your feedback" button. */
export async function myFeedback(db: Db, me: SessionUser | null, buildId: string) {
	if (!me) return null;
	return db.first<{ id: string }>(
		'SELECT id FROM feedback WHERE build_id = ? AND reviewer_id = ?',
		buildId,
		me.id
	);
}
