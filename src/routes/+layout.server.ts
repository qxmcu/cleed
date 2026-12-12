import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = ({ locals }) => ({
	csrfToken: locals.csrfToken,
	theme: locals.theme,
	user: locals.user
});
