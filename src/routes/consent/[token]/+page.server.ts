import { env } from 'cloudflare:workers';
import { parentView } from '#lib/server/consent/teen.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, setHeaders }) => {
	setHeaders({ 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex' });
	return { view: await parentView(env, params.token), token: params.token };
};
