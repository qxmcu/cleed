// The landing page's portfolio preview (build-spec › Landing, item 4). A fixed copy of the
// seeded demo member asha_builds (scripts/seed.ts), so the preview renders the same in every
// environment, including production where the seed never runs. Always shown labelled "Example".
export const EXAMPLE_PROFILE = {
	handle: 'asha_builds',
	name: 'Asha R.',
	city: 'Thiruvananthapuram',
	oneLiner: 'I build small tools for big monsoons',
	badges: ['builder'] as const,
	career: [
		{ kind: 'Education', title: 'B.Tech, Computer Science', org: 'CET Thiruvananthapuram' },
		{ kind: 'Experience', title: 'Frontend intern', org: 'Zoho' },
		{ kind: 'Award', title: "Winner, HACK'TVM 2026", org: 'IEEE SB CET' }
	],
	build: {
		name: 'Monsoon Alerts CLI',
		oneLiner: 'Rain warnings for Kerala districts in your terminal.',
		status: 'Launched',
		stack: ['rust', 'openweather']
	}
};
