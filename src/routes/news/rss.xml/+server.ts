// RSS feed of the newest items on the news page (see src/lib/server/rss.ts).
import { env } from 'cloudflare:workers';
import { newsChannel, serveRss } from '#lib/server/rss.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = () =>
	serveRss(env.PUBLIC_ORIGIN, '/news/rss.xml', () => newsChannel(env.DB));
