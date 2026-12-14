// Community rules shared by the server and the forms (build-spec › Create community).
export const COMMUNITY_CATEGORIES = [
	{ id: 'technology', label: 'Technology' },
	{ id: 'programming', label: 'Programming' },
	{ id: 'ai', label: 'AI' },
	{ id: 'security', label: 'Security' },
	{ id: 'opensource', label: 'Open source' },
	{ id: 'projects', label: 'Projects' },
	{ id: 'design', label: 'Design' },
	{ id: 'help', label: 'Help' },
	{ id: 'careers', label: 'Careers' },
	{ id: 'fun', label: 'Fun' },
	{ id: 'regional', label: 'Regional' },
	{ id: 'other', label: 'Other' }
] as const;
export type CommunityCategory = (typeof COMMUNITY_CATEGORIES)[number]['id'];

export const BANNER_COLORS = ['terracotta', 'ochre', 'olive', 'dusty-blue', 'clay'] as const;
export const BANNER_MOTIFS = ['leaf', 'spiral', 'sun', 'wave', 'comb', 'seed'] as const;
export type BannerColor = (typeof BANNER_COLORS)[number];

export const COMMUNITY_SORTS = ['active', 'newest', 'az'] as const;
export type CommunitySort = (typeof COMMUNITY_SORTS)[number];
export const COMMUNITY_POST_SORTS = ['hot', 'active', 'new', 'top', 'controversial'] as const;
export type CommunityPostSort = (typeof COMMUNITY_POST_SORTS)[number];

export const NAME_MIN = 3;
export const NAME_MAX = 21;
export const ONE_LINER_MAX = 100;
export const DESCRIPTION_MAX = 1000;
export const RULES_MAX = 10;
export const OWNED_MAX = 3;
export const CREATE_KARMA = 100;
export const CREATE_DAYS = 30;
export const PINNED_MAX = 3;
export const RESERVED_SLUGS = [
	'new',
	'invite',
	'admin',
	'mod',
	'mods',
	'cleed',
	'official',
	'support',
	'all'
];

export const NOTIFY_LEVELS = [
	{ id: 'all', label: 'All posts' },
	{ id: 'highlights', label: 'Highlights' },
	{ id: 'off', label: 'Off' }
] as const;
export type NotifyLevel = (typeof NOTIFY_LEVELS)[number]['id'];

export function communitySlug(name: string) {
	return name
		.normalize('NFKD')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, NAME_MAX)
		.replace(/-+$/, '');
}

/** A community banner as stored: {color, motif}, with olive and leaf for anything unreadable. */
export function parseBanner(s: string | null): { color: BannerColor; motif: string } {
	try {
		const b = JSON.parse(s ?? '{}') as { color?: string; motif?: string };
		return {
			color: (BANNER_COLORS as readonly string[]).includes(b.color ?? '')
				? (b.color as BannerColor)
				: 'olive',
			motif: (BANNER_MOTIFS as readonly string[]).includes(b.motif ?? '') ? b.motif! : 'leaf'
		};
	} catch {
		return { color: 'olive', motif: 'leaf' };
	}
}

// Community flairs (migrations/0020_community_flairs.sql). Post flairs: every new post in a
// community picks one, and a community keeps at least FLAIRS_MIN. User flairs: optional labels
// members wear in the community; mods can make picking one part of joining.
export const FLAIR_KINDS = ['post', 'user'] as const;
export type FlairKind = (typeof FLAIR_KINDS)[number];
export const FLAIR_COLORS = [
	'neutral',
	'terracotta',
	'ochre',
	'olive',
	'dusty-blue',
	'clay'
] as const;
export type FlairColor = (typeof FLAIR_COLORS)[number];
export const FLAIR_NAME_MAX = 32;
export const POST_FLAIRS_MIN = 2;
export const FLAIRS_MAX = 20;
export const DEFAULT_POST_FLAIRS: readonly { name: string; color: FlairColor }[] = [
	{ name: 'Discussion', color: 'ochre' },
	{ name: 'Question', color: 'olive' },
	{ name: 'Showcase', color: 'terracotta' },
	{ name: 'Resource', color: 'dusty-blue' }
];
export type CommunityFlair = { id: string; name: string; color: FlairColor };
