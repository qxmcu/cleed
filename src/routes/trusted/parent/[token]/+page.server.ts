// /trusted/parent/<token>: the parent's page from the email (no sign-in). Approve or decline a
// pending adult Trusted colleague, and see (names only) or remove the teen's Trusted colleagues.
import { env } from 'cloudflare:workers';
import { Db } from '#lib/server/db.ts';
import { parentPage } from '#lib/server/dm/trusted.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, setHeaders, depends }) => {
	setHeaders({ 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex' });
	depends('trusted:parent');
	return { token: params.token, view: await parentPage(env, new Db(env.DB), params.token) };
};
