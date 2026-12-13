// /c/invite/<token>: an invite link to a community (private communities are invite-only).
import { env } from 'cloudflare:workers';
import { invitePreview } from '#lib/server/content/private-communities.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, locals, setHeaders }) => {
	setHeaders({ 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex' });
	return {
		token: params.token,
		signedIn: !!locals.me,
		view: await invitePreview(env, params.token)
	};
};
