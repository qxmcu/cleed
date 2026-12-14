import { env } from 'cloudflare:workers';
import { Db } from '#lib/server/db.ts';
import { gifsOnTap } from '#lib/server/auth/session.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => ({
	adult: locals.me?.ageBand === '18+',
	showMature: locals.me?.prefs.showMature === true,
	personalise: locals.me?.prefs.personalise === true,
	gifsOnTap: gifsOnTap(locals.me),
	swearMask: locals.me?.prefs.swearMask !== false,
	reduceMotion: locals.me?.prefs.reduceMotion === true,
	defaultTab: locals.me?.prefs.defaultTab ?? 'latest',
	interests: locals.me
		? (
				await new Db(env.DB).all<{ topic: string }>(
					'SELECT topic FROM interests WHERE user_id = ? LIMIT 20',
					locals.me.id
				)
			).map((r) => r.topic)
		: []
});
