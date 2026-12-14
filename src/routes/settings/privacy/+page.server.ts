// Settings › Privacy and safety (build-spec › Settings).
import { env } from 'cloudflare:workers';
import { redirect } from '@sveltejs/kit';
import { Db } from '#lib/server/db.ts';
import { loadPrivacy } from '#lib/server/content/privacy.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, depends }) => {
	if (!locals.me) redirect(303, '/signin?next=/settings/privacy');
	depends('app:privacy');
	try {
		return { privacy: await loadPrivacy(new Db(env.DB), locals.me), failed: false };
	} catch (problem) {
		console.error(JSON.stringify({ event: 'privacy_load', error: String(problem) }));
		return { privacy: null, failed: true };
	}
};
