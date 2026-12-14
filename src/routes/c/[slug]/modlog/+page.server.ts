import { env } from 'cloudflare:workers';
import { error } from '@sveltejs/kit';
import { Db } from '#lib/server/db.ts';
import { publicModlog } from '#lib/server/moderation/queries.ts';
import { canSeeCommunity } from '#lib/server/content/private-communities.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url, params, locals, setHeaders }) => {
	const db = new Db(env.DB);
	const community = await db.first<{ id: string; visibility: string }>(
		'SELECT id, visibility FROM communities WHERE slug = ?',
		params.slug
	);
	// A private community's log is for its members only; to anyone else it doesn't exist (6·L13).
	if (!community || !(await canSeeCommunity(db, locals.me, community.id, community.visibility)))
		error(404, { code: 'not_found', message: 'This page wandered off.' });
	if (community.visibility === 'private') setHeaders({ 'cache-control': 'private, no-store' });
	return publicModlog(db, url.searchParams, community.id);
};
