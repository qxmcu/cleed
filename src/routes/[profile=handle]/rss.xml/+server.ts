// RSS feed of a member's newest public posts and builds (adults who allow search engines only;
// see src/lib/server/rss.ts).
import { env } from 'cloudflare:workers';
import { profileChannel, serveRss } from '#lib/server/rss.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ params }) => {
	const handle = params.profile.slice(1);
	return serveRss(env.PUBLIC_ORIGIN, `/@${handle}/rss.xml`, () => profileChannel(env.DB, handle));
};
