// Interest topics (interests.topic, validated here since migration 0011), picked at onboarding
// step 2 and in Settings › Preferences. Global topics, grouped for the picker. The first 11 ids
// are the original set; ids are stored, so never rename one.
export const INTEREST_GROUPS = [
	{ id: 'build', label: 'Building' },
	{ id: 'deep', label: 'Deep tech' },
	{ id: 'industry', label: 'Industries' },
	{ id: 'craft', label: 'Craft and career' }
] as const;
export type InterestGroup = (typeof INTEREST_GROUPS)[number]['id'];

export const INTEREST_TOPICS = [
	{ id: 'ai', label: 'AI', group: 'deep' },
	{ id: 'web', label: 'Web', group: 'build' },
	{ id: 'mobile', label: 'Mobile', group: 'build' },
	{ id: 'security', label: 'Security', group: 'build' },
	{ id: 'open_source', label: 'Open source', group: 'build' },
	{ id: 'design', label: 'Design', group: 'craft' },
	{ id: 'game_dev', label: 'Game dev', group: 'build' },
	{ id: 'hardware', label: 'Hardware', group: 'deep' },
	{ id: 'research', label: 'Research', group: 'deep' },
	{ id: 'startups', label: 'Startups', group: 'industry' },
	{ id: 'india_tech', label: 'India tech', group: 'industry' },
	{ id: 'frontend', label: 'Frontend', group: 'build' },
	{ id: 'backend', label: 'Backend', group: 'build' },
	{ id: 'devops', label: 'DevOps', group: 'build' },
	{ id: 'cloud', label: 'Cloud', group: 'build' },
	{ id: 'databases', label: 'Databases', group: 'build' },
	{ id: 'languages', label: 'Programming languages', group: 'build' },
	{ id: 'linux', label: 'Linux', group: 'build' },
	{ id: 'desktop_apps', label: 'Desktop apps', group: 'build' },
	{ id: 'browser_ext', label: 'Browser extensions', group: 'build' },
	{ id: 'no_code', label: 'No-code and automation', group: 'build' },
	{ id: 'data_science', label: 'Data science', group: 'deep' },
	{ id: 'machine_learning', label: 'Machine learning', group: 'deep' },
	{ id: 'robotics', label: 'Robotics', group: 'deep' },
	{ id: 'embedded', label: 'Embedded and IoT', group: 'deep' },
	{ id: 'ar_vr', label: 'AR and VR', group: 'deep' },
	{ id: 'quantum', label: 'Quantum computing', group: 'deep' },
	{ id: 'space', label: 'Space tech', group: 'deep' },
	{ id: 'web3', label: 'Blockchain and web3', group: 'deep' },
	{ id: 'networking', label: 'Networking', group: 'deep' },
	{ id: 'fintech', label: 'Fintech', group: 'industry' },
	{ id: 'healthtech', label: 'Health tech', group: 'industry' },
	{ id: 'edtech', label: 'Edtech', group: 'industry' },
	{ id: 'climate_tech', label: 'Climate tech', group: 'industry' },
	{ id: 'creator_tools', label: 'Creator tools', group: 'industry' },
	{ id: 'music_audio', label: 'Music and audio tech', group: 'industry' },
	{ id: 'world_tech', label: 'World tech news', group: 'industry' },
	{ id: 'ui_ux', label: 'UI and UX', group: 'craft' },
	{ id: 'product', label: 'Product', group: 'craft' },
	{ id: 'careers', label: 'Careers and jobs', group: 'craft' },
	{ id: 'competitive', label: 'Competitive programming', group: 'craft' },
	{ id: 'hackathons', label: 'Hackathons', group: 'craft' },
	{ id: 'productivity', label: 'Productivity', group: 'craft' },
	{ id: 'learning', label: 'Learning to code', group: 'craft' }
] as const satisfies readonly { id: string; label: string; group: InterestGroup }[];
export type InterestId = (typeof INTEREST_TOPICS)[number]['id'];
export const isInterest = (t: string): t is InterestId => INTEREST_TOPICS.some((i) => i.id === t);
/** At most this many interests per member, so ranking reads stay small. */
export const INTERESTS_MAX = 20;
