// Settings › Sign-in methods (build-spec › Settings; Key user flow 3).
import { env } from 'cloudflare:workers';
import { Db } from '#lib/server/db.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	const me = locals.me!;
	const db = new Db(env.DB);
	const [identities, user] = await Promise.all([
		db.all<{ id: string; provider: string; provider_handle: string | null; linked_at: number }>(
			'SELECT id, provider, provider_handle, linked_at FROM identities WHERE user_id = ? ORDER BY linked_at',
			me.id
		),
		db.first<{ is_builder: number; builder_method: string | null }>(
			'SELECT is_builder, builder_method FROM users WHERE id = ?',
			me.id
		)
	]);
	return {
		identities: identities.map((i) => ({
			id: i.id,
			provider: i.provider,
			handle: i.provider_handle,
			linkedAt: i.linked_at
		})),
		isBuilder: user?.is_builder === 1,
		builderMethod: user?.builder_method ?? null,
		linked: url.searchParams.get('linked'),
		already: url.searchParams.get('already'),
		error: url.searchParams.get('error'),
		errorProvider: url.searchParams.get('provider')
	};
};
