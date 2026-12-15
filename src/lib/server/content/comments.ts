// Comments (build-spec › Post page › Comments): nested 3 levels (depth 0–2). Replies to a
// depth-2 comment keep depth 2 and are read through "Continue thread →". Swear masking is
// stored at write time. Sorts: Best (score), Newest, Oldest, with keyset paging of top-level
// comments, 25 per page.
import { parseFlair } from './community-flairs.ts';
import type { CommunityFlair } from '../../shared/communities.ts';
import { hasMutedWord, mutedWords } from './privacy.ts';
import { GIPHY_KEY, giphyUrl, verifyGiphy } from './giphy.ts';
import { ApiError, errors } from '../errors.ts';
import { Db } from '../db.ts';
import { canSeePostCommunity } from './private-communities.ts';
import type { SessionUser } from '../auth/session.ts';
import { canSeeMature, masksSwears, type Actor } from '../permissions.ts';
import { ulid } from '../../shared/ulid.ts';
import { maskText } from './swears.ts';
import { renderMarkdown } from './markdown.ts';
import { notifyMentions } from './posts.ts';
import { notify } from '../notify/notify.ts';
import { privateLabelRows, type PrivateLabel } from '../moderation/queries.ts';
import { moderationWordLists, reviewContent } from '../moderation/review.ts';
import { encodeCursor, decodeCursor, PAGE_SIZE } from './feed.ts';
import { closeTargetStatements } from '../moderation/close.ts';
import { latestConsent, consentStatement } from '../consent.ts';
import { uploadsEnabled } from '../media/store.ts';
import { releaseMedia } from '../media/release.ts';

export const COMMENT_MAX = 10_000;
export const COMMENT_SORTS = ['best', 'newest', 'oldest'] as const;
export type CommentSort = (typeof COMMENT_SORTS)[number];
const MAX_DEPTH = 2;

export type CommentView = {
	id: string;
	parentId: string | null;
	depth: number;
	author: {
		id: string;
		handle: string;
		name: string;
		suspended: boolean;
		isOp: boolean;
		/** Their user flair in the post's community. */
		flair?: CommunityFlair | null;
	} | null;
	html: string;
	createdAt: number;
	editedAt: number | null;
	score: number;
	myVote: -1 | 0 | 1;
	status: 'live' | 'held' | 'removed' | 'deleted';
	isOwn: boolean;
	/** The Markdown source, sent only to the author so they can edit it. */
	source?: string;
	hasMore: boolean;
	replies: CommentView[];
	labels?: PrivateLabel[];
	/** One photo or GIF, when uploads are on. */
	media?: {
		url: string;
		alt: string;
		kind: 'photo' | 'gif';
		width: number;
		height: number;
	} | null;
};

type Row = {
	id: string;
	parent_id: string | null;
	author_id: string | null;
	body: string;
	body_html: string;
	body_html_masked: string;
	depth: number;
	status: CommentView['status'];
	score: number;
	edited_at: number | null;
	created_at: number;
	media: string | null;
	handle: string | null;
	display_name: string | null;
	author_status: string | null;
	moderation_version: number;
};

const COLS = `c.id, c.parent_id, c.author_id, c.body, c.body_html, c.body_html_masked, c.depth, c.status, c.score,
	c.edited_at, c.created_at, c.moderation_version, c.media, u.handle, u.display_name, u.status AS author_status`;

/** Replies shown under each comment on the post page; "Continue thread" opens the rest. */
const REPLIES_PER_PARENT = 10;
/** Replies under each comment in a "Continue thread" view. */
const ROOT_REPLIES = 50;

/** A comment's photo or GIF, stored as JSON on the comment. */
type CommentMedia = {
	key: string;
	/** R2 key for Cleed-hosted media; null for a GIPHY GIF (shown from media.giphy.com). */
	r2: string | null;
	alt: string;
	kind: 'photo' | 'gif';
	w: number;
	h: number;
};

function mediaView(raw: string | null): CommentView['media'] {
	if (!raw) return null;
	try {
		const m = JSON.parse(raw) as CommentMedia;
		const giphy = GIPHY_KEY.exec(m.key)?.[1];
		const url = giphy ? giphyUrl(giphy) : mediaOrigin && m.r2 ? `${mediaOrigin}/${m.r2}` : null;
		if (!url) return null;
		return {
			url,
			alt: m.alt,
			kind: m.kind,
			width: m.w,
			height: m.h
		};
	} catch {
		return null;
	}
}

// Set per request from env, so toView can build media URLs without threading env through.
let mediaOrigin: string | null = null;
function useMediaOrigin(env: Env) {
	mediaOrigin =
		uploadsEnabled(env) && env.MEDIA_ORIGIN ? env.MEDIA_ORIGIN.replace(/\/$/, '') : null;
}

/**
 * Checks a comment's photo or GIF: a live GIF from the Cleed GIF set, or the member's own
 * upload (alt text required). Uploads must be switched on.
 */
async function parseCommentMedia(env: Env, me: Actor, raw: unknown): Promise<CommentMedia | null> {
	if (!raw || typeof raw !== 'object') return null;
	const picked = raw as { key?: unknown };
	if (typeof picked.key === 'string' && GIPHY_KEY.test(picked.key)) {
		// A GIPHY GIF: G only for under-18 members, up to PG-13 for adults.
		const g = await verifyGiphy(env, picked.key, me.ageBand === '18+' ? 'pg-13' : 'g');
		return { key: g.key, r2: null, alt: g.title, kind: 'gif', w: g.width, h: g.height };
	}
	if (!uploadsEnabled(env))
		throw new ApiError(400, 'uploads_disabled', 'Photos and GIFs aren’t available yet.');
	const r = raw as { key?: unknown; alt?: unknown };
	const key = typeof r.key === 'string' && /^[a-f0-9]{64}$/.test(r.key) ? r.key : '';
	const m = key
		? await env.DB.prepare(
				`SELECT m.r2_key, m.mime, m.width, m.height,
				        EXISTS (SELECT 1 FROM media_uploads u WHERE u.sha256 = m.sha256 AND u.user_id = ?) AS mine,
				        (SELECT g.title FROM gif_library g WHERE g.sha256 = m.sha256 AND g.removed = 0) AS gif_title
				   FROM media m WHERE m.sha256 = ? AND m.scope = 'public'`
			)
				.bind(me.id, key)
				.first<{
					r2_key: string;
					mime: string;
					width: number;
					height: number;
					mine: number;
					gif_title: string | null;
				}>()
		: null;
	if (!m || (!m.gif_title && !m.mine))
		throw new ApiError(400, 'comment_media', 'Upload the photo again.');
	const alt = m.gif_title ?? (typeof r.alt === 'string' ? r.alt.trim().slice(0, 250) : '');
	if (!alt) throw new ApiError(400, 'alt_required', 'Add alt text to the photo.');
	return {
		key,
		r2: m.r2_key,
		alt,
		kind: m.mime === 'image/gif' || m.gif_title ? 'gif' : 'photo',
		w: m.width,
		h: m.height
	};
}

type Post = {
	id: string;
	author_id: string;
	status: string;
	is_locked: number;
	slug: string;
	type: string;
	title: string | null;
	is_mature: number;
	community_id: string | null;
};

async function livePost(env: Env, postId: string): Promise<Post> {
	const p = await env.DB.prepare(
		'SELECT id, author_id, status, is_locked, slug, type, title, is_mature, community_id FROM posts WHERE id = ?'
	)
		.bind(postId)
		.first<Post>();
	if (!p || p.status !== 'live') throw errors.notFound();
	return p;
}

export async function createComment(
	env: Env,
	request: Request,
	me: Actor,
	postId: string,
	raw: { body?: unknown; parentId?: unknown; contentAck?: unknown; media?: unknown },
	waitUntil: (p: Promise<unknown>) => void,
	now = Date.now()
) {
	const body = typeof raw.body === 'string' ? raw.body.replace(/\r\n/g, '\n').trim() : '';
	const media = await parseCommentMedia(env, me, raw.media);
	if (!body && !media) throw new ApiError(400, 'body_required', 'Write something first.');
	if ([...body].length > COMMENT_MAX)
		throw new ApiError(400, 'body_too_long', 'That comment is too long.');
	const post = await livePost(env, postId);
	if (post.is_mature && post.author_id !== me.id && !canSeeMature(me)) throw errors.notFound();
	if (!(await canSeePostCommunity(new Db(env.DB), me, post.community_id))) throw errors.notFound();
	if (
		post.community_id &&
		(await env.DB.prepare(
			'SELECT 1 FROM community_bans WHERE community_id = ? AND user_id = ? AND (expires_at IS NULL OR expires_at > ?)'
		)
			.bind(post.community_id, me.id, now)
			.first())
	)
		throw errors.forbidden('You are banned from that community.');
	if (post.is_locked) throw new ApiError(403, 'locked', 'Comments are locked');
	const blocked = await env.DB.prepare(
		'SELECT 1 FROM blocks WHERE (user_id = ? AND blocked_id = ?) OR (user_id = ? AND blocked_id = ?) LIMIT 1'
	)
		.bind(post.author_id, me.id, me.id, post.author_id)
		.first();
	if (blocked) throw errors.forbidden("You can't comment here.");

	let depth = 0;
	let parentAuthor: string | null = null;
	const parentId = typeof raw.parentId === 'string' && raw.parentId ? raw.parentId : null;
	if (parentId) {
		const parent = await env.DB.prepare(
			'SELECT post_id, depth, author_id, status FROM comments WHERE id = ?'
		)
			.bind(parentId)
			.first<{ post_id: string; depth: number; author_id: string | null; status: string }>();
		if (!parent || parent.post_id !== postId || parent.status !== 'live') throw errors.notFound();
		depth = Math.min(parent.depth + 1, MAX_DEPTH);
		parentAuthor = parent.author_id;
	}

	const ack = await latestConsent(env, me.id, 'content_ack');
	if (!ack && raw.contentAck !== true) {
		throw new ApiError(
			428,
			'content_ack_required',
			'Please read and accept the posting notice first.'
		);
	}

	const id = ulid(now);
	const words = await moderationWordLists(env);
	const statements = [
		env.DB.prepare(
			`INSERT INTO comments (id, post_id, parent_id, author_id, body, body_masked, body_html, body_html_masked, depth, status, created_at, media)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
		).bind(
			id,
			postId,
			parentId,
			me.id,
			body,
			maskText(body, new Set(words.masked)),
			renderMarkdown(body, { mask: false, extraWords: words.always }),
			renderMarkdown(body, { mask: true, extraWords: words.masked }),
			depth,
			'live',
			now,
			media ? JSON.stringify(media) : null
		),
		env.DB.prepare(
			'UPDATE posts SET comment_count = comment_count + 1, last_activity_at = ? WHERE id = ?'
		).bind(now, postId)
	];
	if (!ack)
		statements.push(
			await consentStatement(env, request, me.id, 'content_ack', 'given', 'dialog', now)
		);
	await env.DB.batch(statements);

	const base = post.type === 'build' ? `/b/${post.id}/${post.slug}` : `/p/${post.id}/${post.slug}`;
	const url = `${base}#c-${id}`;
	waitUntil(
		Promise.allSettled([
			reviewContent(env, `comment:${id}`),
			notifyMentions(env, me, body, `comment:${postId}:${id}`, url),
			notify(env, {
				userId: post.author_id,
				type: 'reply',
				actorId: me.id,
				target: `comment:${postId}:${id}`,
				groupKey: `reply:post:${postId}`,
				text: `${me.displayName} replied to your post`,
				url
			}),
			parentAuthor && parentAuthor !== post.author_id
				? notify(env, {
						userId: parentAuthor,
						type: 'reply',
						actorId: me.id,
						target: `comment:${postId}:${id}`,
						groupKey: `reply:comment:${parentId}`,
						text: `${me.displayName} replied to your comment`,
						url
					})
				: Promise.resolve()
		])
	);
	return { id, depth, url };
}

export async function editComment(
	env: Env,
	me: SessionUser,
	id: string,
	raw: { body?: unknown },
	waitUntil: (p: Promise<unknown>) => void,
	now = Date.now()
) {
	const body = typeof raw.body === 'string' ? raw.body.replace(/\r\n/g, '\n').trim() : '';
	if (!body) throw new ApiError(400, 'body_required', 'Write something first.');
	if ([...body].length > COMMENT_MAX)
		throw new ApiError(400, 'body_too_long', 'That comment is too long.');
	const c = await env.DB.prepare('SELECT author_id, status, created_at FROM comments WHERE id = ?')
		.bind(id)
		.first<{ author_id: string | null; status: string; created_at: number }>();
	if (!c || c.status === 'deleted' || c.status === 'removed') throw errors.notFound();
	if (c.author_id !== me.id) throw errors.forbidden('Only the author can edit this comment.');
	const words = await moderationWordLists(env);
	await env.DB.prepare(
		'UPDATE comments SET body = ?, body_masked = ?, body_html = ?, body_html_masked = ?, edited_at = ?, moderation_version = moderation_version + 1 WHERE id = ?'
	)
		.bind(
			body,
			maskText(body, new Set(words.masked)),
			renderMarkdown(body, { mask: false, extraWords: words.always }),
			renderMarkdown(body, { mask: true, extraWords: words.masked }),
			now - c.created_at > 10 * 60_000 ? now : null,
			id
		)
		.run();
	waitUntil(reviewContent(env, `comment:${id}`));
	return { ok: true };
}

/** Deleted comments keep their place in the thread as "[deleted]". */
export async function deleteComment(env: Env, me: SessionUser, id: string) {
	const c = await env.DB.prepare(
		'SELECT author_id, status, post_id, media FROM comments WHERE id = ?'
	)
		.bind(id)
		.first<{ author_id: string | null; status: string; post_id: string; media: string | null }>();
	if (!c || c.status === 'deleted') throw errors.notFound();
	if (c.author_id !== me.id) throw errors.forbidden('Only the author can delete this comment.');
	await env.DB.batch([
		env.DB.prepare(
			"UPDATE comments SET status = 'deleted', body = '', body_masked = '', body_html = '', body_html_masked = '', media = NULL WHERE id = ? AND status != 'deleted'"
		).bind(id),
		// The post's "N comments" stops counting it (only when this call did the delete).
		env.DB.prepare(
			'UPDATE posts SET comment_count = max(0, comment_count - 1) WHERE id = ? AND changes() > 0'
		).bind(c.post_id),
		// Nothing is left to review: open reports and AI review flags close with the comment.
		...closeTargetStatements(env.DB, 'comment:' + id)
	]);
	// Its photo is deleted from storage once nothing else uses it (media/release.ts).
	const key = c.media ? commentMediaKey(c.media) : null;
	if (key) await releaseMedia(env, me.id, [key]).catch(() => 0);
	return { ok: true };
}

function commentMediaKey(raw: string): string | null {
	try {
		const m = JSON.parse(raw) as Partial<CommentMedia>;
		return m.kind === 'photo' && typeof m.key === 'string' ? m.key : null;
	} catch {
		return null;
	}
}

function toView(
	r: Row,
	me: SessionUser | null,
	mask: boolean,
	opId: string,
	votes: Map<string, 1 | -1>
): CommentView {
	const gone = r.status === 'deleted' || r.status === 'removed';
	const suspended = r.author_status === 'banned';
	return {
		id: r.id,
		parentId: r.parent_id,
		depth: r.depth,
		author:
			gone || !r.author_id
				? null
				: {
						id: r.author_id,
						handle: suspended ? '' : (r.handle ?? ''),
						name: suspended ? '[suspended]' : (r.display_name ?? '[deleted]'),
						suspended,
						isOp: r.author_id === opId
					},
		html: gone ? '' : mask ? r.body_html_masked : r.body_html,
		media: gone ? null : mediaView(r.media),
		createdAt: r.created_at,
		editedAt: r.edited_at,
		score: Math.round(r.score),
		myVote: votes.get(r.id) ?? 0,
		status: r.status,
		isOwn: !!me && r.author_id === me.id,
		...(!!me && r.author_id === me.id && !gone ? { source: r.body } : {}),
		hasMore: false,
		replies: []
	};
}

/**
 * One page of the thread: top-level comments by sort (keyset), each with up to 2 levels of
 * replies. With `root`, the thread below one comment ("Continue thread →").
 */
export async function loadComments(
	env: Env,
	db: Db,
	me: SessionUser | null,
	post: { id: string; author_id: string; community_id?: string | null },
	opts: { sort: CommentSort; cursor: string | null; root?: string | null }
) {
	useMediaOrigin(env);
	const mask = masksSwears(me);
	const c = decodeCursor(opts.cursor);
	let top: Row[];
	if (opts.root) {
		top = await db.all<Row>(
			`SELECT ${COLS} FROM comments c LEFT JOIN users u ON u.id = c.author_id WHERE c.id = ? AND c.post_id = ?`,
			opts.root,
			post.id
		);
	} else if (opts.sort === 'best') {
		top = await db.all<Row>(
			`SELECT ${COLS} FROM comments c INDEXED BY comments_post_depth_score LEFT JOIN users u ON u.id = c.author_id
			  WHERE c.post_id = ? AND c.depth = 0 AND c.parent_id IS NULL AND (c.status != 'held' OR c.author_id = ?)
			  ${c ? 'AND (c.score < ? OR (c.score = ? AND c.id < ?))' : ''}
			  ORDER BY c.score DESC, c.id DESC LIMIT ?`,
			post.id,
			me?.id ?? null,
			...(c ? [c.k, c.k, c.id] : []),
			PAGE_SIZE + 1
		);
	} else {
		const desc = opts.sort === 'newest';
		top = await db.all<Row>(
			`SELECT ${COLS} FROM comments c INDEXED BY comments_post_depth_created LEFT JOIN users u ON u.id = c.author_id
			  WHERE c.post_id = ? AND c.depth = 0 AND c.parent_id IS NULL AND (c.status != 'held' OR c.author_id = ?)
			  ${c ? `AND (c.created_at ${desc ? '<' : '>'} ? OR (c.created_at = ? AND c.id ${desc ? '<' : '>'} ?))` : ''}
			  ORDER BY c.created_at ${desc ? 'DESC' : 'ASC'}, c.id ${desc ? 'DESC' : 'ASC'} LIMIT ?`,
			post.id,
			me?.id ?? null,
			...(c ? [c.k, c.k, c.id] : []),
			PAGE_SIZE + 1
		);
	}
	const more = !opts.root && top.length > PAGE_SIZE;
	top = top.slice(0, PAGE_SIZE);

	// Replies are capped per parent (not across the page), so a busy thread can't push other
	// threads' replies out; a parent with more gets "Continue thread".
	const perParent = opts.root ? ROOT_REPLIES : REPLIES_PER_PARENT;
	const truncated = new Set<string>();
	const repliesTo = async (parents: Row[]) => {
		if (!parents.length) return [];
		const rows = await db.all<Row & { rn: number }>(
			`SELECT * FROM (
			   SELECT ${COLS}, row_number() OVER (PARTITION BY c.parent_id ORDER BY c.created_at, c.id) AS rn
			     FROM comments c LEFT JOIN users u ON u.id = c.author_id
			    WHERE c.parent_id IN (SELECT value FROM json_each(?)) AND (c.status != 'held' OR c.author_id = ?)
			 ) WHERE rn <= ? ORDER BY created_at, id`,
			JSON.stringify(parents.map((t) => t.id)),
			me?.id ?? null,
			perParent + 1
		);
		for (const r of rows) if (r.rn > perParent && r.parent_id) truncated.add(r.parent_id);
		return rows.filter((r) => r.rn <= perParent);
	};
	const level1 = await repliesTo(top);
	const level2 = await repliesTo(level1);
	const deeper = level2.length
		? await db.all<{ parent_id: string }>(
				`SELECT DISTINCT parent_id FROM comments WHERE parent_id IN (${level2.map(() => '?').join(',')}) AND status != 'held'`,
				...level2.map((t) => t.id)
			)
		: [];

	// Comments hidden by the post author ("Hide this user's comments on my posts").
	const all = [...top, ...level1, ...level2];
	const authorIds = [...new Set(all.map((r) => r.author_id).filter((x): x is string => !!x))];
	const hiddenAuthors = authorIds.length
		? new Set(
				(
					await db.all<{ muted_id: string }>(
						`SELECT muted_id FROM mutes WHERE user_id = ? AND kind = 'hide_comments' AND muted_id IN (SELECT value FROM json_each(?))`,
						post.author_id,
						JSON.stringify(authorIds)
					)
				).map((r) => r.muted_id)
			)
		: new Set<string>();
	const votes = new Map<string, 1 | -1>();
	if (me && all.length) {
		for (const v of await db.all<{ target_id: string; value: 1 | -1 }>(
			`SELECT target_id, value FROM votes WHERE user_id = ? AND target_type = 'comment' AND target_id IN (SELECT value FROM json_each(?))`,
			me.id,
			JSON.stringify(all.map((r) => r.id))
		))
			votes.set(v.target_id, v.value);
	}

	const hiddenForViewer = new Set<string>();
	if (me && authorIds.length) {
		const ids = JSON.stringify(authorIds);
		for (const { id } of await db.all<{ id: string }>(
			`SELECT muted_id AS id FROM mutes WHERE user_id = ? AND kind = 'mute' AND muted_id IN (SELECT value FROM json_each(?))
			 UNION SELECT blocked_id FROM blocks WHERE user_id = ? AND blocked_id IN (SELECT value FROM json_each(?))
			 UNION SELECT user_id FROM blocks WHERE blocked_id = ? AND user_id IN (SELECT value FROM json_each(?))`,
			me.id,
			ids,
			me.id,
			ids,
			me.id,
			ids
		))
			hiddenForViewer.add(id);
	}
	const moderator =
		me?.role === 'admin' ||
		!!(
			me &&
			(await db.first(
				`SELECT 1 FROM posts p JOIN community_mods m ON m.community_id = p.community_id WHERE p.id = ? AND m.user_id = ?`,
				post.id,
				me.id
			))
		);
	const labelTargets = me ? all.filter((row) => row.author_id === me.id || moderator) : [];
	const labels = new Map<string, PrivateLabel[]>();
	const labelPage = labelTargets.slice(0, 25);
	const matches = await Promise.all(
		labelPage.map(({ id, moderation_version }) =>
			privateLabelRows(db, 'comment:' + id, moderation_version)
		)
	);
	for (const [index, found] of matches.entries()) {
		if (found.length) labels.set(labelPage[index]!.id, found);
	}
	const words = me ? await mutedWords(db, me.id) : [];
	const keep = (r: Row) =>
		(r.status !== 'held' || r.author_id === me?.id || moderator) &&
		// Muted words (Settings › Privacy) hide others' comments for this member.
		!(words.length && r.author_id !== me?.id && hasMutedWord(r.body, words)) &&
		!(
			r.author_id &&
			(hiddenForViewer.has(r.author_id) ||
				(me?.id === post.author_id && hiddenAuthors.has(r.author_id)))
		);
	const views = new Map<string, CommentView>();
	for (const r of all.filter(keep)) {
		const view = toView(r, me, mask, post.author_id, votes);
		const ownLabels = labels.get(r.id);
		if (ownLabels) view.labels = ownLabels;
		views.set(r.id, view);
	}
	// Commenters' user flairs in the post's community (one primary-key lookup per page).
	if (post.community_id && authorIds.length) {
		const flairs = await db.all<{ user_id: string; id: string; name: string; color: string }>(
			`SELECT m.user_id, f.id, f.name, f.color FROM community_members m
			   JOIN community_flairs f ON f.id = m.user_flair_id
			  WHERE m.community_id = ? AND m.user_id IN (SELECT value FROM json_each(?))`,
			post.community_id,
			JSON.stringify(authorIds)
		);
		const byUser = new Map(flairs.map((f) => [f.user_id, parseFlair(JSON.stringify(f))]));
		for (const r of all) {
			const v = views.get(r.id);
			const flair = r.author_id ? byUser.get(r.author_id) : null;
			if (v?.author && flair && !v.author.suspended) v.author.flair = flair;
		}
	}
	const deeperSet = new Set(deeper.map((d) => d.parent_id));
	for (const r of [...level1, ...level2]) {
		const v = views.get(r.id);
		const parent = r.parent_id ? views.get(r.parent_id) : undefined;
		if (v && parent) parent.replies.push(v);
	}
	for (const r of level2) {
		const v = views.get(r.id);
		if (v && deeperSet.has(r.id)) v.hasMore = true;
	}
	for (const id of truncated) {
		const v = views.get(id);
		if (v) v.hasMore = true;
	}
	const items = top.filter(keep).map((t) => views.get(t.id)!);
	const last = top[top.length - 1];
	const nextCursor =
		more && last
			? encodeCursor({ k: opts.sort === 'best' ? last.score : last.created_at, id: last.id })
			: null;
	void env;
	return { items, nextCursor };
}
