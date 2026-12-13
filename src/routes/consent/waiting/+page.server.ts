import { env } from 'cloudflare:workers';
import { redirect } from '@sveltejs/kit';
import { waitingView } from '#lib/server/consent/teen.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	if (!locals.me) redirect(303, '/signin');
	if (locals.me.status !== 'awaiting_parent') redirect(303, '/');
	return { waiting: await waitingView(env, locals.me.id) };
};
