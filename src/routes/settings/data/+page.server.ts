import { env } from 'cloudflare:workers';
import { error } from '@sveltejs/kit';
import { Db } from '#lib/server/db.ts';
import type { Provider } from '#lib/shared/providers.ts';
import type { PageServerLoad } from './$types';

export type DataPage = {
	consents: {
		type: string;
		version: string;
		active: boolean;
		at: number;
		method: string | null;
		required: boolean;
		withdrawable: boolean;
	}[];
	accepted: { terms: string | null; privacy: string | null };
	current: { terms: string; privacy: string };
	exports: { id: string; createdAt: number; expiresAt: number; downloadedAt: number | null }[];
	reauthUntil: number | null;
};

export const load: PageServerLoad = async ({ fetch, locals, url }) => {
	const res = await fetch('/api/me/data');
	if (!res.ok)
		error(res.status, { code: 'load_failed', message: 'Couldn’t load your data settings.' });
	const providers = await new Db(env.DB).all<{ provider: Provider }>(
		'SELECT provider FROM identities WHERE user_id = ? ORDER BY linked_at',
		locals.me!.id
	);
	return {
		...((await res.json()) as DataPage),
		providers: providers.map((p) => p.provider),
		mismatch: url.searchParams.get('reauth') === 'mismatch'
	};
};
