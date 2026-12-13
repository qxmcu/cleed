// /news/:id/:slug (build-spec › Screens › News item page). Public and crawlable.
import { env } from 'cloudflare:workers';
import { error, redirect } from '@sveltejs/kit';
import { Db } from '#lib/server/db.ts';
import { newsItem } from '#lib/server/news/feed.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, url, setHeaders }) => {
	if (!/^[0-9A-HJKMNP-TV-Z]{26}$/.test(params.id))
		error(404, { code: 'not_found', message: 'This page wandered off.' });
	const page = await newsItem(new Db(env.DB, env.APP_ENV === 'development'), locals.me, params.id);
	if (!page) error(404, { code: 'not_found', message: 'This news item has been archived.' });
	if (
		!url.pathname.endsWith('/' + params.slug) ||
		page.item.url !== `/news/${params.id}/${params.slug}`
	)
		redirect(308, page.item.url);
	setHeaders({ 'cache-control': locals.me ? 'private, no-store' : 'public, max-age=300' });
	return {
		...page,
		signedIn: !!locals.me,
		learn: locals.me?.ageBand === '18+' && !!locals.me.prefs.personalise
	};
};
