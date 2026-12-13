import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, params, url, setHeaders }) => {
	setHeaders({ 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex' });
	if (!locals.me) redirect(303, `/signin?next=${encodeURIComponent(url.pathname)}`);
	return { token: params.token, handle: locals.me.handle };
};
