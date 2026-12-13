// Fixed lists shared by the UI and the server. Values match the CHECK constraints in
// migrations/0001_init.sql; labels follow the spec's sentence-case microcopy.

export const FLAIRS = [
	{ id: 'show_and_tell', label: 'Show & Tell' },
	{ id: 'devlog', label: 'Devlog' },
	{ id: 'engineering', label: 'Engineering' },
	{ id: 'design', label: 'Design' },
	{ id: 'ai_workflow', label: 'AI Workflow' },
	{ id: 'discussion', label: 'Discussion' },
	{ id: 'ask', label: 'Ask' },
	{ id: 'news', label: 'News' }
] as const;
export type Flair = (typeof FLAIRS)[number]['id'];

// Badge tooltips are derived from the spec's definitions of each badge (wording pending review).
export const BADGES = {
	builder: {
		label: 'Builder',
		tone: 'olive',
		tip: 'Verified builder: has shown real, shipped work.'
	},
	mod: { label: 'Mod', tone: 'dusty-blue', tip: 'Moderates this community.' },
	admin: { label: 'Admin', tone: 'terracotta', tip: 'Runs Cleed and handles reports and appeals.' },
	op: { label: 'OP', tone: 'neutral', tip: 'Wrote the post this comment is on.' },
	new_here: {
		label: 'New here',
		tone: 'ochre',
		tip: 'One of their first 3 posts. These can’t be downvoted. Say hi.'
	},
	mature: { label: 'Mature', tone: 'clay', tip: 'Marked Mature by the author or the mods.' },
	ai_assisted: {
		label: 'AI-assisted',
		tone: 'neutral',
		tip: 'The author says AI helped make this.'
	},
	collaborator: { label: 'Collaborator', tone: 'neutral', tip: 'Credited on this build.' },
	ai_slop: {
		label: 'AI slop',
		tone: 'clay',
		tip: '15 or more members marked this as low-effort AI content.'
	},
	ai_needs_work: {
		label: 'Used AI, needs improvement',
		tone: 'neutral',
		tip: 'Made by a builder under 18. Members think it leans on AI and needs more work. Be kind and specific in your feedback.'
	}
} as const;
export type BadgeKind = keyof typeof BADGES;

// Marks and how to earn them (Blueprint: Profiles). Icons per spec: Microcopy and illustrations.
export const MARKS = [
	{ id: 'first_ship', label: 'First Ship', how: 'Post your first build.', icon: 'first-boat' },
	{ id: 'five_ships', label: '5 Ships', how: 'Post 5 builds.', icon: 'five-boats' },
	{ id: 'ten_ships', label: '10 Ships', how: 'Post 10 builds.', icon: 'ten-boats' },
	{
		id: 'ship_friday_top5',
		label: 'Ship Friday Top 5',
		how: 'Finish in the top 5 of a Ship Friday.',
		icon: 'star'
	},
	{
		id: 'helpful_critic',
		label: 'Helpful Critic',
		how: 'Get 10 reviews marked helpful.',
		icon: 'quill'
	},
	{ id: 'mentor', label: 'Mentor', how: 'Get 50 reviews marked helpful.', icon: 'lantern' },
	{
		id: 'community_founder',
		label: 'Community Founder',
		how: 'Start a community.',
		icon: 'tree'
	},
	{ id: 'early_member', label: 'Early Member', how: 'One of the first 500 members.', icon: 'seed' }
] as const;
export type MarkId = (typeof MARKS)[number]['id'];

export const ASK_DOWNVOTE_REASONS = [
	{ id: 'unclear_question', label: 'Unclear question' },
	{ id: 'already_answered', label: 'Already answered' },
	{ id: 'not_enough_detail', label: 'Not enough detail' },
	{ id: 'off_topic', label: 'Off-topic' }
] as const;
