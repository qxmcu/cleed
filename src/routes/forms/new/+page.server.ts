// /forms/new: make a feedback form for one of the member's live builds.
import { env } from 'cloudflare:workers';
import { redirect } from '@sveltejs/kit';
import { Db } from '#lib/server/db.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url, setHeaders }) => {
	setHeaders({ 'cache-control': 'private, no-store' });
	const me = locals.me;
	if (!me) redirect(303, '/signin?next=' + encodeURIComponent(url.pathname + url.search));
	// Uses posts (author_id, created_at); a member's builds are few.
	const builds = await new Db(env.DB).all<{ id: string; name: string }>(
		`SELECT p.id, b.name FROM posts p JOIN builds b ON b.post_id = p.id
		  WHERE p.author_id = ? AND p.type = 'build' AND p.status = 'live'
		  ORDER BY p.created_at DESC LIMIT 50`,
		me.id
	);
	const wanted = url.searchParams.get('build');
	return { builds, build: builds.some((b) => b.id === wanted) ? wanted! : (builds[0]?.id ?? '') };
};
