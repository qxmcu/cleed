// /messages/new-group: start a group chat. Community owners and mods can attach it to their
// community (open to every member, or private); anyone else starts a private group.
import { redirect } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { Db } from '#lib/server/db.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	if (!locals.me) redirect(303, `/signin?next=${encodeURIComponent(url.pathname + url.search)}`);
	const db = new Db(env.DB);
	const communities = await db.all<{ slug: string; name: string }>(
		`SELECT c.slug, c.name FROM community_mods m INDEXED BY community_mods_user
		   JOIN communities c ON c.id = m.community_id
		  WHERE m.user_id = ? AND c.archived = 0 ORDER BY c.name LIMIT 50`,
		locals.me.id
	);
	const wanted = url.searchParams.get('community');
	return {
		communities,
		community: communities.some((c) => c.slug === wanted) ? wanted : '',
		teen: locals.me.ageBand === '14-17'
	};
};
