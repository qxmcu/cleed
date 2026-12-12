import { error } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import type { PageServerLoad } from './$types';

// Dev-only: renders each system page through the real error path.
// /dev/error/404, /401, /403, /429, /500, /daily_limit, /maintenance, /crash (unexpected error)
export const load: PageServerLoad = ({ params }) => {
	if (env.APP_ENV !== 'development')
		error(404, { message: 'This page wandered off.', code: 'not_found' });
	const s = params.status;
	if (s === 'crash') throw new Error('dev crash: this message must never reach the page');
	if (s === 'daily_limit') error(503, { message: 'Daily limit', code: 'daily_limit' });
	if (s === 'maintenance')
		error(503, { message: 'Maintenance', code: 'maintenance', until: Date.now() + 2 * 3_600_000 });
	if (s === '429') error(429, { message: 'Slow down', code: 'rate_limited', retryAfter: 30 });
	const n = Number(s);
	error(Number.isInteger(n) && n >= 400 && n < 600 ? n : 404, { message: 'dev', code: 'dev' });
};
