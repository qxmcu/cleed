// Everything the post page needs (build-spec › Post page): the post with the viewer's
// masking, its states (deleted, removed, held, locked, Mature, author suspended), the build,
// community breadcrumb and the first page of comments.
import { parseFlair } from './community-flairs.ts';
import type { CommunityFlair } from '../../shared/communities.ts';
import type { Db } from '../db.ts';
import type { SessionUser } from '../auth/session.ts';
import { canSeeMature, canDownvote, isAdmin } from '../permissions.ts';
import { line, masking } from './masking.ts';
import { plainExcerpt } from './markdown.ts';
import { postUrl } from './posts.ts';
import { privateLabels } from '../moderation/queries.ts';
import { loadComments, type CommentSort } from './comments.ts';
import { canSeePostCommunity } from './private-communities.ts';
import type { Flair } from '../../shared/catalog.ts';
import {
	AI_MARK_MIN_ACCOUNT_MS,
	AI_MARK_THRESHOLD,
	aiMarkKind,
	aiMarkView,
	type AiMarkLabel,
	type AiMarkState
} from '../../shared/ai-marks.ts';
import { uploadsEnabled } from '../media/store.ts';
import { avatarUrl, publicMediaUrl } from '../media/serve.ts';

export type PostPage = {
	post: {
		id: string;
		url: string;
		type: 'post' | 'discussion' | 'devlog' | 'build';
		title: string | null;
		html: string;
		/** Plain-text start of the body for link previews (empty for Mature or gone posts). */
		summary: string;
		flair: Flair;
		status: 'live' | 'held' | 'removed' | 'deleted';
		removedReason: string | null;
		isLocked: boolean;
		isMature: boolean;
		aiAssisted: boolean;
		/** The member label: public once a moderator confirms it; before that, author and mods only. */
		aiMark: AiMarkLabel | null;
		/** True while the label waits for a moderator (only the author and mods get it). */
		aiMarkPending: boolean;
		/** The viewer moderates this post and can confirm or dismiss the label. */
		canReviewAiMark: boolean;
		/** Which mark this post takes (by the author's age), and whether the viewer set it. */
		aiMarkKind: AiMarkLabel;
		myAiMark: boolean;
		canAiMark: boolean;
		feedbackMode: string | null;
		score: number;
		myVote: -1 | 0 | 1;
		bookmarked: boolean;
		commentCount: number;
		createdAt: number;
		editedAt: number | null;
		newHere: boolean;
		isOwn: boolean;
		topAnswerId: string | null;
		link: {
			url: string;
			title: string | null;
			description: string | null;
			site: string | null;
		} | null;
		/** The news item a Discussion is about. */
		news: { url: string; title: string; source: string } | null;
		images: {
			key: string;
			alt: string;
			ai: boolean;
			url: string;
			width: number;
			height: number;
		}[];
		author: {
			id: string;
			handle: string;
			name: string;
			suspended: boolean;
			isBuilder: boolean;
			following: boolean;
			avatarUrl: string | null;
		} | null;
		community: {
			slug: string;
			name: string;
			/** The community's post flair on this post. */
			flair: CommunityFlair | null;
			/** The author's user flair in this community. */
			authorFlair: CommunityFlair | null;
		} | null;
		hubId: string | null;
		build: {
			name: string;
			oneLiner: string;
			status: string;
			links: Record<string, string>;
			stack: string[];
			feedbackCount: number;
			coverKey: string | null;
			score: number;
			feedbackPrivate: boolean;
			featured: boolean;
			queued: boolean;
			collaborators: { id: string; handle: string; name: string }[];
			invited: boolean;
			collaborator: boolean;
			hub: { slug: string; name: string } | null;
		} | null;
	};
	labels?: Awaited<ReturnType<typeof privateLabels>>;
	matureMode: 'blurred' | 'hidden' | 'shown';
	canComment: boolean;
	canDownvote: boolean;
	landingFeature: { on: boolean } | null;
	comments: Awaited<ReturnType<typeof loadComments>>;
	/** Photo and GIF uploads are switched on (R2 bound and UPLOADS_ENABLED). */
	uploads: boolean;
	/** GIPHY search is on (GIPHY_API_KEY set). */
	giphy: boolean;
};

type Row = {
	id: string;
	author_id: string;
	type: PostPage['post']['type'];
	title: string | null;
	body_html: string;
	body_masked: string;
	body_html_masked: string;
	flair: Flair;
	status: PostPage['post']['status'];
	is_locked: number;
	is_mature: number;
	moderation_version: number;
	community_hidden: number;
	also_main: number;
	ai_assisted: number;
	ai_marks: number;
	ai_mark_state: AiMarkState;
	featured_at: number | null;
	age_band: string | null;
	feedback_mode: string | null;
	score: number;
	comment_count: number;
	created_at: number;
	edited_at: number | null;
	newcomer: number;
	pinned_comment_id: string | null;
	link_url: string | null;
	link_meta: string | null;
	news_json: string | null;
	images: string;
	slug: string;
	community_id: string | null;
	community_flair_id: string | null;
	hub_id: string | null;
	handle: string | null;
	display_name: string | null;
	author_status: string | null;
	is_builder: number | null;
	avatar_key: string | null;
};

export async function loadPostPage(
	env: Env,
	db: Db,
	me: SessionUser | null,
	id: string,
	opts: { sort?: CommentSort; root?: string | null } = {}
): Promise<PostPage | null> {
	if (!/^[0-9A-Z]{26}$/.test(id)) return null;
	const p = await db.first<Row>(
		`SELECT p.id, p.author_id, p.type, p.title, p.body_masked, p.body_html, p.body_html_masked, p.flair, p.status, p.is_locked,
		        p.is_mature, p.moderation_version, p.ai_assisted, p.feedback_mode, p.score, p.comment_count, p.created_at, p.edited_at,
		        p.newcomer, p.pinned_comment_id, p.link_url, p.link_meta, p.images, p.slug, p.community_id, p.community_flair_id, p.community_hidden, p.also_main, p.hub_id,
		        p.ai_marks, p.ai_mark_state, p.featured_at, u.age_band, u.handle, u.display_name, u.status AS author_status, u.is_builder, u.avatar_key,
		        (SELECT json_object('id', n.id, 'slug', n.slug, 'title', n.title, 'source', s.name)
		           FROM news_items n JOIN news_sources s ON s.id = n.source_id WHERE n.id = p.news_item_id) AS news_json
		   FROM posts p LEFT JOIN users u ON u.id = p.author_id WHERE p.id = ?`,
		id
	);
	if (!p) return null;
	const own = !!me && me.id === p.author_id;
	// Held posts: the author sees "Held for review"; everyone else gets a 404.
	if (p.status === 'held' && !own && !(me && isAdmin(me))) return null;

	if (p.community_hidden && !p.also_main && !own && me?.role !== 'admin') return null;
	if (!own && !(await canSeePostCommunity(db, me, p.community_id))) return null;
	if (p.is_mature && (me?.ageBand !== '18+' || (!canSeeMature(me) && !own))) return null;
	if (
		me &&
		!own &&
		(await db.first(
			`SELECT 1 FROM blocks WHERE (user_id = ? AND blocked_id = ?) OR (user_id = ? AND blocked_id = ?) LIMIT 1`,
			me.id,
			p.author_id,
			p.author_id,
			me.id
		))
	)
		return null;
	const masks = await masking(db, me);
	const mask = masks.mask;
	const labels = await privateLabels(
		db,
		'post:' + p.id,
		me,
		p.author_id,
		p.community_id,
		p.moderation_version
	);
	const minorAuthor = p.age_band !== '18+';
	// Moderators of this post: admins and the post's community mods (same rule as private labels).
	const moderator =
		!!me &&
		p.ai_marks >= AI_MARK_THRESHOLD &&
		(me.role === 'admin' ||
			(!!p.community_id &&
				!!(await db.first(
					'SELECT 1 FROM community_mods WHERE community_id = ? AND user_id = ?',
					p.community_id,
					me.id
				))));
	const aiView = aiMarkView(
		p.ai_marks,
		p.ai_mark_state,
		minorAuthor,
		moderator ? 'mod' : own ? 'author' : 'public'
	);
	const [build, community, myVote, bookmark, following, removal, myAiMark] = await Promise.all([
		p.type === 'build'
			? db.first<{
					name: string;
					one_liner: string;
					build_status: string;
					links: string;
					stack: string;
					feedback_count: number;
					cover_key: string | null;
					build_score: number;
					feedback_private: number;
					featured_order: number | null;
					queued_at: number | null;
				}>(
					`SELECT name, one_liner, build_status, links, stack, feedback_count, cover_key, build_score,
					        feedback_private, featured_order, queued_at FROM builds WHERE post_id = ?`,
					p.id
				)
			: null,
		p.community_id
			? db.first<{ slug: string; name: string; flair: string | null; author_flair: string | null }>(
					`SELECT c.slug, c.name,
					        (SELECT json_object('id', f.id, 'name', f.name, 'color', f.color)
					           FROM community_flairs f WHERE f.id = ?) AS flair,
					        (SELECT json_object('id', f.id, 'name', f.name, 'color', f.color)
					           FROM community_members m JOIN community_flairs f ON f.id = m.user_flair_id
					          WHERE m.community_id = c.id AND m.user_id = ?) AS author_flair
					   FROM communities c WHERE c.id = ?`,
					p.community_flair_id,
					p.author_id,
					p.community_id
				)
			: null,
		me
			? db.first<{ value: 1 | -1 }>(
					"SELECT value FROM votes WHERE user_id = ? AND target_type = 'post' AND target_id = ?",
					me.id,
					p.id
				)
			: null,
		me
			? db.first('SELECT 1 FROM bookmarks WHERE user_id = ? AND target = ?', me.id, `post:${p.id}`)
			: null,
		me && !own
			? db.first(
					"SELECT 1 FROM follows WHERE follower_id = ? AND followee_type = 'user' AND followee_id = ?",
					me.id,
					p.author_id
				)
			: null,
		p.status === 'removed'
			? db.first<{ reason: string }>(
					'SELECT rule AS reason FROM moderation_actions WHERE target = ? ORDER BY created_at DESC LIMIT 1',
					`post:${p.id}`
				)
			: null,
		me && !own
			? db.first('SELECT 1 FROM ai_marks WHERE post_id = ? AND user_id = ?', p.id, me.id)
			: null
	]);

	const gone = p.status === 'deleted' || p.status === 'removed';
	// Collaborators show on the build only once they confirm; the viewer sees their own invite.
	const [collabs, hub] =
		build && !gone
			? await Promise.all([
					db.all<{ user_id: string; handle: string; display_name: string; confirmed: number }>(
						`SELECT c.user_id, u.handle, u.display_name, c.confirmed FROM collaborators c
						   JOIN users u ON u.id = c.user_id
						  WHERE c.build_id = ? AND c.left_at IS NULL AND u.status = 'active'
						  ORDER BY c.created_at`,
						p.id
					),
					p.hub_id
						? db.first<{ slug: string; name: string }>(
								'SELECT slug, name FROM hubs WHERE id = ? AND archived = 0',
								p.hub_id
							)
						: null
				])
			: [[], null];
	const suspended = p.author_status === 'banned';
	let link: PostPage['post']['link'] = null;
	if (!gone && p.link_url) {
		let meta: { title?: string | null; description?: string | null; site?: string | null } = {};
		try {
			meta = p.link_meta ? (JSON.parse(p.link_meta) as typeof meta) : {};
		} catch {
			meta = {};
		}
		link = {
			url: p.link_url,
			title: meta.title ?? null,
			description: meta.description ?? null,
			site: meta.site ?? null
		};
	}
	let news: PostPage['post']['news'] = null;
	if (!gone && p.news_json) {
		try {
			const n = JSON.parse(p.news_json) as {
				id: string;
				slug: string | null;
				title: string;
				source: string;
			};
			news = { url: `/news/${n.id}/${n.slug || 'item'}`, title: n.title, source: n.source };
		} catch {
			news = null;
		}
	}
	const title = build?.name ?? p.title;
	const matureMode: PostPage['matureMode'] = !p.is_mature
		? 'shown'
		: canSeeMature(me) || own
			? 'blurred'
			: 'hidden';
	const images = await postImages(env, db, p.images);
	const comments = await loadComments(
		env,
		db,
		me,
		{ id: p.id, author_id: p.author_id, community_id: p.community_id },
		{ sort: opts.sort ?? 'best', cursor: null, root: opts.root ?? null }
	);

	return {
		...(labels?.length ? { labels } : {}),
		post: {
			id: p.id,
			url: postUrl(p),
			type: p.type,
			title: gone || !title ? null : line(title, masks),
			html: gone || matureMode === 'hidden' ? '' : mask ? p.body_html_masked : p.body_html,
			summary: gone || p.is_mature ? '' : plainExcerpt(p.body_masked, 200),
			flair: p.flair,
			status: p.status,
			removedReason: removal?.reason ?? null,
			isLocked: p.is_locked === 1,
			isMature: p.is_mature === 1,
			aiAssisted: p.ai_assisted === 1,
			aiMark: gone ? null : aiView.label,
			aiMarkPending: !gone && aiView.pending,
			canReviewAiMark: !gone && moderator && !own && p.ai_marks >= AI_MARK_THRESHOLD,
			aiMarkKind: aiMarkKind(minorAuthor),
			myAiMark: !!myAiMark,
			canAiMark:
				!!me && !own && p.status === 'live' && Date.now() - me.createdAt >= AI_MARK_MIN_ACCOUNT_MS,
			feedbackMode: p.feedback_mode,
			score: Math.round(p.score),
			myVote: myVote?.value ?? 0,
			bookmarked: !!bookmark,
			commentCount: p.comment_count,
			createdAt: p.created_at,
			editedAt: p.edited_at,
			newHere: p.newcomer === 1,
			isOwn: own,
			topAnswerId: p.pinned_comment_id,
			link,
			news,
			images: gone ? [] : images,
			author: gone
				? null
				: {
						id: p.author_id,
						handle: suspended ? '' : (p.handle ?? ''),
						name: suspended ? '[suspended]' : (p.display_name ?? '[deleted]'),
						suspended,
						isBuilder: p.is_builder === 1,
						following: !!following,
						avatarUrl: suspended ? null : avatarUrl(env, p.avatar_key)
					},
			community: community
				? {
						slug: community.slug,
						name: community.name,
						flair: parseFlair(community.flair),
						authorFlair: gone ? null : parseFlair(community.author_flair)
					}
				: null,
			hubId: p.hub_id,
			build:
				build && !gone
					? {
							name: line(build.name, masks),
							oneLiner: line(build.one_liner, masks),
							status: build.build_status,
							links: safeJson(build.links),
							stack: safeJson(build.stack),
							feedbackCount: build.feedback_count,
							coverKey: build.cover_key,
							score: build.build_score,
							feedbackPrivate: build.feedback_private === 1,
							featured: own && build.featured_order !== null,
							queued: build.queued_at !== null,
							collaborators: collabs
								.filter((c) => c.confirmed === 1)
								.map((c) => ({ id: c.user_id, handle: c.handle, name: c.display_name })),
							invited: !!me && collabs.some((c) => c.user_id === me.id && c.confirmed === 0),
							collaborator: !!me && collabs.some((c) => c.user_id === me.id && c.confirmed === 1),
							hub: hub ?? null
						}
					: null
		},
		matureMode,
		canComment: !!me && me.status === 'active' && p.status === 'live' && !p.is_locked,
		canDownvote: !!me && (isAdmin(me) || me.karma >= 50),
		/** Admins can feature builds and devlogs on the landing page ("Built on Cleed"). */
		landingFeature:
			!!me && isAdmin(me) && (p.type === 'build' || p.type === 'devlog')
				? { on: p.featured_at !== null }
				: null,
		/** Photo and GIF buttons in the comment box. */
		uploads: uploadsEnabled(env),
		giphy: !!env.GIPHY_API_KEY,
		comments
	};
}

/** A post's images with their stored sizes; none while uploads are off. */
async function postImages(env: Env, db: Db, raw: string) {
	const list = safeJson<{ key: string; alt: string; ai: boolean }[]>(raw);
	if (!Array.isArray(list) || !list.length || !uploadsEnabled(env)) return [];
	const keys = list.map((i) => i.key).filter((k) => /^[a-f0-9]{64}$/.test(k));
	if (!keys.length) return [];
	const sizes = await db.all<{ sha256: string; r2_key: string; width: number; height: number }>(
		`SELECT sha256, r2_key, width, height FROM media WHERE sha256 IN (${keys.map(() => '?').join(',')})`,
		...keys
	);
	return list.flatMap((i) => {
		const m = sizes.find((s) => s.sha256 === i.key);
		const url = m ? publicMediaUrl(env, m.r2_key) : null;
		return m && url
			? [{ key: i.key, alt: i.alt, ai: !!i.ai, url, width: m.width, height: m.height }]
			: [];
	});
}

function safeJson<T>(s: string): T {
	try {
		return JSON.parse(s) as T;
	} catch {
		return [] as T;
	}
}

export { canDownvote };
