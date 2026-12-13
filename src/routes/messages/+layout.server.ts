// /messages: the inbox (Chats and Requests) beside the open chat on wide screens.
import { redirect } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { Db } from '#lib/server/db.ts';
import { latestConsent } from '#lib/server/consent.ts';
import { inbox, unreadCounts } from '#lib/server/dm/service.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ locals, url, setHeaders, depends }) => {
	if (!locals.me) redirect(303, `/signin?next=${encodeURIComponent(url.pathname + url.search)}`);
	setHeaders({ 'cache-control': 'private, no-store' });
	depends('dm:inbox');
	const db = new Db(env.DB, env.APP_ENV === 'development');
	const folder: 'inbox' | 'requests' =
		url.searchParams.get('folder') === 'requests' ? 'requests' : 'inbox';
	try {
		const [consent, list, counts] = await Promise.all([
			latestConsent(env, locals.me.id, 'dm_terms'),
			inbox(env, db, locals.me, folder, null),
			unreadCounts(db, locals.me)
		]);
		return {
			termsAccepted: consent?.action === 'given',
			folder,
			list,
			counts,
			teen: locals.me.ageBand === '14-17',
			listError: false
		};
	} catch (e) {
		console.error(JSON.stringify({ level: 'error', event: 'dm_inbox', message: String(e) }));
		return {
			termsAccepted: true,
			folder,
			list: { items: [], nextCursor: null },
			counts: { chats: 0, requests: 0 },
			teen: locals.me.ageBand === '14-17',
			listError: true
		};
	}
};
