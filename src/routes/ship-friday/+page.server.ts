// Ship Friday (build-spec › Key user flow 7): this week's launch board and past winners.
import { env } from 'cloudflare:workers';
import { Db } from '#lib/server/db.ts';
import { loadBoard } from '#lib/server/ship-friday-route.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	const db = new Db(env.DB);
	try {
		return { board: await loadBoard(db, locals.me), signedIn: !!locals.me, failed: false };
	} catch (e) {
		console.error('ship friday board failed', e);
		return { board: null, signedIn: !!locals.me, failed: true };
	}
};
