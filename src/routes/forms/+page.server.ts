// /forms: the member's feedback forms (build-spec › Feedback forms).
import { env } from 'cloudflare:workers';
import { redirect } from '@sveltejs/kit';
import { listMyForms } from '#lib/server/forms/forms.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url, setHeaders }) => {
	setHeaders({ 'cache-control': 'private, no-store' });
	if (!locals.me) redirect(303, '/signin?next=' + encodeURIComponent(url.pathname));
	try {
		return { ...(await listMyForms(env, locals.me)), failed: false };
	} catch (err) {
		console.error(JSON.stringify({ level: 'error', where: 'forms', message: String(err) }));
		return { items: [], failed: true };
	}
};
