// /messages/<id>: one conversation (members only).
import { error, redirect } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { Db } from '#lib/server/db.ts';
import { ApiError } from '#lib/server/errors.ts';
import { listMessages } from '#lib/server/dm/service.ts';
import { REPORT_REASONS } from '#lib/shared/reports.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, url }) => {
	if (!locals.me) redirect(303, `/signin?next=${encodeURIComponent(url.pathname)}`);
	// The messages layout already sends cache-control: private, no-store.
	if (!/^[0-9A-HJKMNP-TV-Z]{26}$/.test(params.id))
		error(404, { code: 'not_found', message: 'This page wandered off.' });
	try {
		const chat = await listMessages(
			env,
			new Db(env.DB, env.APP_ENV === 'development'),
			locals.me,
			params.id,
			null
		);
		return {
			chat,
			meId: locals.me.id,
			reasons: REPORT_REASONS.filter((r) => r.id !== 'community_rule' && r.id !== 'fake_role').map(
				(r) => ({
					value: r.id,
					label: r.label
				})
			)
		};
	} catch (e) {
		if (e instanceof ApiError && e.status === 404)
			error(404, { code: 'not_found', message: 'This page wandered off.' });
		throw e;
	}
};
