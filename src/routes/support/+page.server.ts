// /support: ways to support Cleed and its maintainer. Public.
import { env } from 'cloudflare:workers';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = () => ({
	canonical: new URL('/support', env.PUBLIC_ORIGIN).href,
	origin: env.PUBLIC_ORIGIN
});
