// RSS feed of a public community's newest posts (see src/lib/server/rss.ts).
import { env } from 'cloudflare:workers';
import { communityChannel, serveRss } from '#lib/server/rss.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ params }) =>
	serveRss(env.PUBLIC_ORIGIN, `/c/${params.slug}/rss.xml`, () =>
		communityChannel(env.DB, params.slug)
	);
