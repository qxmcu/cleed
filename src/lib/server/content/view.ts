// Maps post rows to the card shapes the UI renders, applying the viewer's swear masking.
import type { PostCardData, QuoteData } from '../../shared/view-types.ts';
import type { Flair } from '../../shared/catalog.ts';
import type { CommunityFlair } from '../../shared/communities.ts';
import { maskLine } from './swears.ts';

const line = (text: string, viewer: Pick<Viewer, 'mask' | 'extra' | 'always'>) =>
	maskLine(text, viewer.mask, { masked: viewer.extra, always: viewer.always });
import { plainExcerpt } from './markdown.ts';
import { postUrl } from './posts.ts';
import { aiMarkView, type AiMarkState } from '../../shared/ai-marks.ts';

export const POST_COLUMNS = `p.seq, p.id, p.author_id, p.type, p.title, p.body, p.body_masked, p.flair, p.community_id,
	p.is_mature, p.moderation_version, p.ai_assisted, p.feedback_mode, p.status, p.score, p.hot_score, p.last_activity_at,
	p.comment_count, p.edited_at, p.created_at, p.newcomer, p.images, p.slug, p.link_url, p.ai_marks, p.ai_mark_state,
	p.quote_of, p.repost, p.repost_count, p.news_item_id, p.controversy, p.community_flair_id`;

export type PostRow = {
	seq: number;
	id: string;
	author_id: string;
	type: 'post' | 'discussion' | 'devlog' | 'build';
	title: string | null;
	body: string;
	body_masked: string;
	flair: Flair;
	community_id: string | null;
	is_mature: number;
	moderation_version: number;
	ai_assisted: number;
	feedback_mode: string | null;
	status: 'live' | 'held' | 'removed' | 'deleted';
	score: number;
	hot_score: number;
	controversy?: number;
	last_activity_at: number;
	comment_count: number;
	edited_at: number | null;
	created_at: number;
	newcomer: number;
	images: string;
	slug: string;
	link_url: string | null;
	ai_marks: number;
	ai_mark_state: AiMarkState;
	quote_of: string | null;
	repost: number;
	repost_count: number;
	news_item_id: string | null;
	community_flair_id?: string | null;
};

export type AuthorRow = {
	id: string;
	handle: string;
	display_name: string;
	status: string;
	is_builder: number;
	role: string;
	age_band?: string | null;
	avatar_key?: string | null;
};
export type BuildBits = {
	post_id: string;
	name: string;
	one_liner: string;
	feedback_count: number;
};

export type Viewer = {
	id: string | null;
	mask: boolean;
	/** The admin's extra masked words (swear and slur lists), so titles mask like bodies (L14). */
	extra?: ReadonlySet<string>;
	/** The admin's slur list, masked in titles even when masking is off (6·L5). */
	always?: ReadonlySet<string>;
	votes: Map<string, 1 | -1>;
	bookmarks: Set<string>;
	/** Community post flairs of the posts on this page (flairsById). */
	communityFlairs?: Map<string, CommunityFlair>;
	/** Turns an avatar key into its URL on the media host (none while uploads are off). */
	avatarOf?: (key: string | null | undefined) => string | null;
};

export function toCard(
	p: PostRow,
	author: AuthorRow | undefined,
	viewer: Viewer,
	build?: BuildBits,
	community?: { slug: string; name: string } | null
): PostCardData {
	const suspended = author?.status === 'banned';
	const body = viewer.mask ? p.body_masked : p.body;
	const title = build?.name ?? p.title;
	return {
		id: p.id,
		url: postUrl(p),
		kind:
			p.type === 'post'
				? 'micro'
				: p.type === 'discussion'
					? 'discussion'
					: p.type === 'build'
						? 'build'
						: 'devlog',
		flair: p.flair,
		title: title ? line(title, viewer) : null,
		excerpt: build
			? line(build.one_liner, viewer)
			: plainExcerpt(body, p.type === 'post' ? 500 : 280),
		author: {
			id: suspended ? undefined : author?.id,
			handle: suspended ? '' : (author?.handle ?? ''),
			name: suspended ? '[suspended]' : (author?.display_name ?? '[deleted]'),
			badges: author?.is_builder ? ['builder'] : [],
			suspended,
			avatarUrl: suspended ? null : (viewer.avatarOf?.(author?.avatar_key) ?? null)
		},
		community: community ?? null,
		communityFlair: p.community_flair_id
			? (viewer.communityFlairs?.get(p.community_flair_id) ?? null)
			: null,
		createdAt: p.created_at,
		editedAt: p.edited_at,
		score: Math.round(p.score),
		myVote: viewer.votes.get(p.id) ?? 0,
		commentCount: p.comment_count,
		feedbackCount: p.type === 'build' ? (build?.feedback_count ?? 0) : null,
		mature: p.is_mature === 1,
		aiAssisted: p.ai_assisted === 1,
		// Feed cards are shared and cached: only a moderator-confirmed label shows here.
		aiMark: aiMarkView(
			p.ai_marks ?? 0,
			p.ai_mark_state ?? 'open',
			author?.age_band !== '18+',
			'public'
		).label,
		newHere: p.newcomer === 1,
		repostCount: p.repost_count ?? 0,
		bookmarked: viewer.bookmarks.has(p.id),
		status: p.status,
		isOwn: !!viewer.id && viewer.id === p.author_id
	};
}

/** Small news bits for quote embeds and news reposts. */
export type NewsBits = {
	id: string;
	slug: string | null;
	title: string;
	ai_brief: string | null;
	source: string;
};

/** The embedded card inside a quote post. A quoted post that is gone shows as unavailable. */
export function toQuote(
	q: PostRow | undefined,
	author: AuthorRow | undefined,
	viewer: Pick<Viewer, 'mask' | 'extra' | 'always'>,
	build?: BuildBits
): QuoteData {
	if (!q || q.status !== 'live')
		return { kind: 'post', url: '', excerpt: '', gone: true, title: null, author: null };
	const body = viewer.mask ? q.body_masked : q.body;
	const title = build?.name ?? q.title;
	const suspended = author?.status === 'banned';
	return {
		kind: q.type === 'build' ? 'build' : 'post',
		url: postUrl(q),
		title: title ? line(title, viewer) : null,
		excerpt: build ? line(build.one_liner, viewer) : plainExcerpt(body, 200),
		author: author
			? {
					handle: suspended ? '' : author.handle,
					name: suspended ? '[suspended]' : author.display_name
				}
			: null,
		createdAt: q.created_at,
		gone: false
	};
}
