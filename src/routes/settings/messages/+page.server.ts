import { env } from 'cloudflare:workers';
import { Db } from '#lib/server/db.ts';
import { listTrusted } from '#lib/server/dm/trusted.ts';
import { readReceipts } from '#lib/server/dm/service.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, setHeaders }) => {
	setHeaders({ 'cache-control': 'private, no-store' });
	const me = locals.me!;
	const db = new Db(env.DB);
	return {
		readReceipts: readReceipts(me),
		teen: me.ageBand === '14-17',
		trusted: await listTrusted(db, me)
	};
};
