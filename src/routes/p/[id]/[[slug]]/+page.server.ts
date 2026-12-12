import { loadPostRoute } from '#lib/server/post-route.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, url, locals }) =>
	loadPostRoute(params.id, url, locals.me);
