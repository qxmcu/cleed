// /messages/new?to=<handle>: the first message to someone (a request, or a direct chat with a
// Trusted colleague). Shown only when the DM rules allow it.
import { error, redirect } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { Db } from '#lib/server/db.ts';
import { messageTarget } from '#lib/server/dm/service.ts';
import { eligibility } from '#lib/server/dm/rules.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	if (!locals.me) redirect(303, `/signin?next=${encodeURIComponent(url.pathname + url.search)}`);
	const handle = (url.searchParams.get('to') ?? '').replace(/^@/, '').slice(0, 40);
	const db = new Db(env.DB);
	const other = handle
		? await db.first<{
				id: string;
				status: string;
				age_band: string | null;
				handle: string;
				display_name: string;
			}>('SELECT id, status, age_band, handle, display_name FROM users WHERE handle = ?', handle)
		: null;
	if (!other) error(404, { code: 'not_found', message: 'This page wandered off.' });
	const target = await messageTarget(db, locals.me, other);
	if (target?.conversationId) redirect(303, `/messages/${target.conversationId}`);
	const e = await eligibility(db, locals.me, other);
	return {
		to: { handle: other.handle, name: other.display_name },
		allowed: e.ok,
		direct: e.ok && e.mode === 'direct',
		teen: e.ok ? e.teen : 'none'
	};
};
