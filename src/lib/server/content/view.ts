// Maps post rows to the card shapes the UI renders, applying the viewer's swear masking.
import type { PostCardData } from '../../shared/view-types.ts';
import type { Flair } from '../../shared/catalog.ts';
import { maskText } from './swears.ts';
import { plainExcerpt } from './markdown.ts';
import { postUrl } from './posts.ts';

export const POST_COLUMNS = `p.seq, p.id, p.author_id, p.type, p.title, p.body, p.body_masked, p.flair, p.community_id,
	p.is_mature, p.moderation_version, p.ai_assisted, p.feedback_mode, p.status, p.score, p.hot_score, p.last_activity_at,
	p.comment_count, p.edited_at, p.created_at, p.newcomer, p.images, p.slug, p.link_url`;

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
	last_activity_at: number;
	comment_count: number;
	edited_at: number | null;
	created_at: number;
	newcomer: number;
	images: string;
	slug: string;
	link_url: string | null;
};

export type AuthorRow = {
	id: string;
	handle: string;
	display_name: string;
	status: string;
	is_builder: number;
	role: string;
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
	votes: Map<string, 1 | -1>;
	bookmarks: Set<string>;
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
		kind: p.type === 'post' ? 'micro' : p.type === 'discussion' ? 'discussion' : 'devlog',
		flair: p.flair,
		title: title ? (viewer.mask ? maskText(title) : title) : null,
		excerpt: build
			? viewer.mask
				? maskText(build.one_liner)
				: build.one_liner
			: plainExcerpt(body, p.type === 'post' ? 500 : 280),
		author: {
			id: suspended ? undefined : author?.id,
			handle: suspended ? '' : (author?.handle ?? ''),
			name: suspended ? '[suspended]' : (author?.display_name ?? '[deleted]'),
			badges: author?.is_builder ? ['builder'] : [],
			suspended
		},
		community: community ?? null,
		createdAt: p.created_at,
		editedAt: p.edited_at,
		score: Math.round(p.score),
		myVote: viewer.votes.get(p.id) ?? 0,
		commentCount: p.comment_count,
		feedbackCount: p.type === 'build' ? (build?.feedback_count ?? 0) : null,
		mature: p.is_mature === 1,
		aiAssisted: p.ai_assisted === 1,
		newHere: p.newcomer === 1,
		bookmarked: viewer.bookmarks.has(p.id),
		status: p.status,
		isOwn: !!viewer.id && viewer.id === p.author_id
	};
}
