import { env } from 'cloudflare:workers';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = () => ({
	canonical: new URL('/features', env.PUBLIC_ORIGIN).href,
	image: new URL('/icon-512.png', env.PUBLIC_ORIGIN).href
});
