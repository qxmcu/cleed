// Re-sign-in for admin tools: /admin and /api/admin/* need an OAuth sign-in within the last
// 24 hours (src/lib/server/auth/admin-fresh.ts). Admins pick a linked provider here and come back
// to the admin page they asked for.
import { env } from 'cloudflare:workers';
import { error, redirect } from '@sveltejs/kit';
import { Db } from '#lib/server/db.ts';
import { adminFresh, adminNext } from '#lib/server/auth/admin-fresh.ts';
import type { Provider } from '#lib/shared/providers.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url, setHeaders }) => {
	setHeaders({ 'cache-control': 'private, no-store' });
	const next = adminNext(url.searchParams.get('next'));
	const me = locals.me;
	if (!me) redirect(303, `/signin?next=${encodeURIComponent(next)}`);
	if (me.role !== 'admin' || me.status !== 'active')
		error(403, { code: 'forbidden', message: 'This page is for admins.' });
	// Already signed in recently (for example after coming back): go straight on.
	if (adminFresh(me) && !url.searchParams.get('error')) redirect(303, next);
	const providers = await new Db(env.DB).all<{ provider: Provider }>(
		'SELECT provider FROM identities WHERE user_id = ? ORDER BY linked_at',
		me.id
	);
	const err = url.searchParams.get('error');
	return {
		next,
		providers: providers.map((p) => p.provider),
		mismatch: url.searchParams.get('reauth') === 'mismatch',
		error:
			err === 'rate_limited'
				? 'Too many tries. Wait a minute, then try again.'
				: err === 'cancelled'
					? 'Sign-in was cancelled.'
					: err
						? 'That sign-in didn’t work. Try again.'
						: null
	};
};
