import { env } from 'cloudflare:workers';
import { Db } from '#lib/server/db.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ locals }) => {
	const db = new Db(env.DB);
	const cooloffUntil =
		locals.me?.status === 'cooloff' && (locals.me.cooloffUntil ?? 0) > Date.now()
			? locals.me.cooloffUntil
			: null;
	const [controls, decision] = locals.appeal
		? [[], null]
		: await Promise.all([
				db.all<{ key: string; value: string }>(
					"SELECT key, value FROM moderation_controls WHERE key IN ('viral_mode', 'announcement')"
				),
				cooloffUntil && locals.me
					? db.first<{ id: string }>(
							`SELECT c.id FROM moderation_cases c JOIN moderation_actions a ON a.id = c.id
			 WHERE c.user_id = ? AND a.action IN ('mute_24h', 'suspend_7d')
			 AND (a.appeal_status IS NULL OR a.appeal_status != 'overturned') ORDER BY c.id DESC LIMIT 1`,
							locals.me.id
						)
					: null
			]);
	const announcement = controls.find(({ key }) => key === 'announcement');
	return {
		csrfToken: locals.csrfToken,
		theme: locals.theme,
		user: locals.user,
		appealOnly: !!locals.appeal,
		cooloffUntil,
		caseId: decision?.id ?? null,
		viral: controls.some(({ key, value }) => key === 'viral_mode' && value === 'true'),
		announcement: announcement ? (JSON.parse(announcement.value) as string) : null
	};
};
