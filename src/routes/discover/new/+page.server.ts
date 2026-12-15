// Build discovery › List a build: pick one of the member's builds and fill in the listing.
import { env } from 'cloudflare:workers';
import { redirect } from '@sveltejs/kit';
import { Db } from '#lib/server/db.ts';
import { listingDraft, myListableBuilds } from '#lib/server/content/discover.ts';
import type { PageServerLoad } from './$types';
import { uploadsEnabled } from '#lib/server/media/store.ts';

export const load: PageServerLoad = async ({ locals, url, setHeaders }) => {
	setHeaders({ 'cache-control': 'private, no-store' });
	if (!locals.me) redirect(303, '/signin?next=' + encodeURIComponent(url.pathname + url.search));
	const db = new Db(env.DB);
	const builds = await myListableBuilds(db, locals.me);
	const requested = url.searchParams.get('build') ?? builds.find((b) => !b.listed)?.id ?? null;
	const draft =
		requested && /^[0-9A-Z]{26}$/.test(requested)
			? await listingDraft(db, locals.me, requested)
			: null;
	return {
		builds: builds.map((b) => ({ id: b.id, name: b.name, listed: !!b.listed })),
		draft,
		uploads: uploadsEnabled(env)
	};
};
