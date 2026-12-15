// Admin › GIFs: the Cleed-hosted GIF set used in comments and chats (docs/last-minute-add-ons.md).
import { env } from 'cloudflare:workers';
import { Db } from '#lib/server/db.ts';
import { requireAdmin } from '#lib/server/moderation/cases.ts';
import { listGifs } from '#lib/server/content/gifs.ts';
import type { PageServerLoad } from './$types';
import { uploadsEnabled } from '#lib/server/media/store.ts';

export const load: PageServerLoad = async ({ locals, url, setHeaders }) => {
	setHeaders({ 'cache-control': 'private, no-store' });
	requireAdmin(locals.me);
	const db = new Db(env.DB, env.APP_ENV === 'development');
	const gifs = await listGifs(env, db, {
		q: url.searchParams.get('q') ?? '',
		cursor: url.searchParams.get('cursor')
	});
	return { gifs, uploads: uploadsEnabled(env) };
};
