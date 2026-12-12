// Interest topics (interests.topic in migration 0001), picked at onboarding step 2.
export const INTEREST_TOPICS = [
	{ id: 'ai', label: 'AI' },
	{ id: 'web', label: 'Web' },
	{ id: 'mobile', label: 'Mobile' },
	{ id: 'security', label: 'Security' },
	{ id: 'open_source', label: 'Open source' },
	{ id: 'design', label: 'Design' },
	{ id: 'game_dev', label: 'Game dev' },
	{ id: 'hardware', label: 'Hardware' },
	{ id: 'research', label: 'Research' },
	{ id: 'startups', label: 'Startups' },
	{ id: 'india_tech', label: 'India tech' }
] as const;
export type InterestId = (typeof INTEREST_TOPICS)[number]['id'];
export const isInterest = (t: string): t is InterestId => INTEREST_TOPICS.some((i) => i.id === t);
