// /trusted/<token>: a teen's Trusted colleague invite. Opened while signed in, then accepted.
import { env } from 'cloudflare:workers';
import { Db } from '#lib/server/db.ts';
import { invitePreview } from '#lib/server/dm/trusted.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, locals, setHeaders }) => {
	setHeaders({ 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex' });
	return {
		token: params.token,
		signedIn: !!locals.me,
		view: await invitePreview(env, new Db(env.DB), locals.me, params.token)
	};
};
