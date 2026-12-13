import { env } from 'cloudflare:workers';
import { error } from '@sveltejs/kit';
import { Db } from '#lib/server/db.ts';
import type { Provider } from '#lib/shared/providers.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ fetch, locals, url }) => {
	const res = await fetch('/api/me/delete');
	if (!res.ok) error(res.status, { code: 'load_failed', message: 'Couldn’t load this page.' });
	const providers = await new Db(env.DB).all<{ provider: Provider }>(
		'SELECT provider FROM identities WHERE user_id = ? ORDER BY linked_at',
		locals.me!.id
	);
	return {
		...((await res.json()) as {
			status: string;
			deletesAt: number | null;
			reauthUntil: number | null;
		}),
		handle: locals.me!.handle,
		providers: providers.map((p) => p.provider),
		mismatch: url.searchParams.get('reauth') === 'mismatch'
	};
};
