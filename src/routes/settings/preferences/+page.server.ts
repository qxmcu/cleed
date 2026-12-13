import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => ({
	adult: locals.me?.ageBand === '18+',
	showMature: locals.me?.prefs.showMature === true,
	personalise: locals.me?.prefs.personalise === true
});
