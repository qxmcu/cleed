import { loadPostRoute } from '#lib/server/post-route.ts';
import { loadBuildExtras } from '#lib/server/build-route.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, url, locals }) => {
	const page = await loadPostRoute(params.id, url, locals.me);
	const b = page.post.build;
	const extras =
		b && page.post.author
			? await loadBuildExtras(locals.me, {
					id: page.post.id,
					authorId: page.post.author.id,
					hubId: page.post.hubId,
					collaborator: b.collaborator,
					coverKey: b.coverKey
				})
			: null;
	return { ...page, extras };
};
