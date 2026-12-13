// Project hub (build-spec › Project hub): name, description, owner and collaborators, stack, the
// latest build card and a newest-first timeline of every devlog and build in the hub.
import { env } from 'cloudflare:workers';
import { error } from '@sveltejs/kit';
import { Db } from '#lib/server/db.ts';
import { loadHubPage } from '#lib/server/content/hubs.ts';
import { postUrl } from '#lib/server/content/posts.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, url, locals }) => {
	const db = new Db(env.DB);
	const me = locals.me;
	const page = await loadHubPage(db, me, params.slug, url.searchParams.get('cursor'));
	if (!page) error(404, { code: 'not_found', message: 'This page wandered off.' });
	// "Add existing post": the owner's latest builds and devlogs that are in no hub yet.
	const candidates =
		page.isOwner && me
			? (
					await db.all<{
						id: string;
						slug: string;
						type: string;
						title: string | null;
						name: string | null;
					}>(
						`SELECT p.id, p.slug, p.type, p.title, b.name FROM posts p INDEXED BY posts_author_created
						   LEFT JOIN builds b ON b.post_id = p.id
						  WHERE p.author_id = ? AND p.hub_id IS NULL AND p.type IN ('build', 'devlog')
						    AND p.status IN ('live', 'held') ORDER BY p.created_at DESC LIMIT 25`,
						me.id
					)
				).map((p) => ({ id: p.id, url: postUrl(p), label: p.name ?? p.title ?? 'Untitled' }))
			: [];
	return { ...page, candidates, signedIn: !!me };
};
