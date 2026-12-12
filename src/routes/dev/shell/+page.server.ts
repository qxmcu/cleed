import { error } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import type { PageServerLoad } from './$types';

// Dev-only component gallery: 404 everywhere except local development (APP_ENV from .dev.vars).
export const load: PageServerLoad = () => {
	if (env.APP_ENV !== 'development') {
		error(404, { message: 'This page wandered off.', code: 'not_found' });
	}
	return {};
};
