// Shapes the card components render. Loaders map D1 rows onto these.
import type { BadgeKind, Flair } from './catalog.ts';
import type { CommunityFlair } from './communities.ts';

export type Author = {
	id?: string;
	handle: string;
	name: string;
	avatarUrl?: string | null;
	badges?: BadgeKind[];
	suspended?: boolean;
};

export type PostStatus = 'live' | 'held' | 'removed' | 'deleted';

export type PostCardData = {
	id: string;
	url: string;
	kind: 'micro' | 'devlog' | 'build' | 'news_share' | 'discussion';
	flair: Flair;
	title?: string | null;
	excerpt: string;
	author: Author;
	community?: { slug: string; name: string } | null;
	/** The community's own post flair, shown next to the site flair. */
	communityFlair?: CommunityFlair | null;
	createdAt: number;
	editedAt?: number | null;
	score: number;
	myVote?: -1 | 0 | 1;
	commentCount: number;
	feedbackCount?: number | null; // set only for builds and self-promo posts
	mature?: boolean;
	aiAssisted?: boolean;
	/** Set once 15 members marked it (src/lib/shared/ai-marks.ts). */
	aiMark?: 'ai_slop' | 'ai_needs_work' | null;
	newHere?: boolean;
	pinned?: boolean;
	bookmarked?: boolean;
	status: PostStatus;
	removedReason?: string | null;
	news?: { source: string; brief?: string | null } | null;
	image?: { src: string; alt: string; width: number; height: number; placeholder?: string } | null;
	isOwn?: boolean;
	/** Plain reposts plus quote posts of this post. */
	repostCount?: number;
	/** Set when the viewer reposted it (post page and own feeds only). */
	reposted?: boolean;
	/** A quote post's embedded post, build or news item. */
	quote?: QuoteData | null;
	/** A plain repost: who reposted it into this feed. The card shows the original post. */
	repostedBy?: Author | null;
};

export type QuoteData = {
	kind: 'post' | 'build' | 'news';
	url: string;
	title: string | null;
	excerpt: string;
	author: { handle: string; name: string } | null;
	source?: string;
	createdAt?: number;
	/** The quoted post was deleted, removed or can't be shown to this viewer. */
	gone: boolean;
};

export type BuildStatus = 'idea' | 'wip' | 'launched';
export type BuildCardData = {
	id: string;
	url: string;
	name: string;
	oneLiner: string;
	status: BuildStatus;
	cover?: { src: string; alt: string; width: number; height: number; placeholder?: string } | null;
	builder: Author;
	stack: string[];
	score: number;
	feedbackCount: number;
};

export type NewsCardData = {
	id: string;
	url: string;
	sourceUrl: string;
	tier: 'A' | 'B';
	source: string;
	title: string;
	excerpt?: string | null;
	brief?: string | null;
	topics: string[];
	/** Topic ids (topics holds their labels), for the "Learn from what I read" tally. */
	topicIds?: string[];
	publishedAt: number;
	discussionCount: number;
	read?: boolean;
	bookmarked?: boolean;
	whyInterest?: string | null;
};

export type CommunityCardData = {
	slug: string;
	name: string;
	oneLiner: string;
	memberCount: number;
	postsThisWeek: number;
	joined: boolean;
	banner?: { color: 'terracotta' | 'ochre' | 'olive' | 'dusty-blue' | 'clay' };
};

export type PersonCardData = Author & {
	bio?: string | null;
	city?: string | null;
	builds: number;
	following: boolean;
	isSelf?: boolean;
};

/** What the app shell needs about the signed-in member. */
export type ShellUser = {
	handle: string;
	name: string;
	avatarUrl?: string | null;
	isAdmin: boolean;
	modOf: { slug: string; name: string }[];
	joined: {
		slug: string;
		name: string;
		color: 'terracotta' | 'ochre' | 'olive' | 'dusty-blue' | 'clay';
	}[];
	unread: number;
	/** Direct messages: conversations with unread messages, plus requests waiting. */
	dmUnread: number;
};

export type NotificationItem = {
	id: string;
	type: string;
	text: string;
	url: string;
	count: number;
	read: boolean;
	createdAt: number;
	actor: { handle: string; displayName: string | null; avatarKey: string | null } | null;
};
