import { env } from 'cloudflare:workers';
import { error } from '@sveltejs/kit';
import { Db } from '#lib/server/db.ts';
import { publicModlog } from '#lib/server/moderation/queries.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url, params }) => {
	const db = new Db(env.DB);
	const community = await db.first<{ id: string }>(
		'SELECT id FROM communities WHERE slug = ?',
		params.slug
	);
	if (!community) error(404, { code: 'not_found', message: 'This page wandered off.' });
	return publicModlog(db, url.searchParams, community.id);
};
