import type { PageServerLoad } from './$types';
import { loadNews } from './load.ts';

export const load: PageServerLoad = async ({ locals, url, setHeaders }) => {
	setHeaders({ 'cache-control': 'private, no-store' });
	return loadNews(locals.me, url, false);
};
