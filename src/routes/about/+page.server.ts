import { env } from 'cloudflare:workers';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = () => ({
	canonical: new URL('/about', env.PUBLIC_ORIGIN).href,
	image: new URL('/og.png', env.PUBLIC_ORIGIN).href
});
