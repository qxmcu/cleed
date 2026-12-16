// README badges at /badge/... (build-spec › Feedback forms): answered in the hook before anything
// can set a cookie, so a badge never carries Set-Cookie and caches cleanly for every reader
// (GitHub fetches README images through its own proxy). Text inside is fixed or a date.
// Top-4 badges exist only once earned and while the listing is up (one indexed lookup).
import { badgeSvg, parseTopBadgePath, type BadgeKind } from '../shared/badges.ts';
import { earnedBadge } from './content/discover-top.ts';

export const isBadgePath = (pathname: string) => pathname.startsWith('/badge/');

function svgResponse(body: string, maxAge: number) {
	return new Response(body, {
		headers: {
			'content-type': 'image/svg+xml; charset=utf-8',
			'content-disposition': 'inline',
			'x-content-type-options': 'nosniff',
			'content-security-policy': "default-src 'none'; sandbox",
			'cache-control': `public, max-age=${maxAge}`,
			'cross-origin-resource-policy': 'cross-origin'
		}
	});
}

/** The feedback badge, or an earned top-4 badge; anything else under /badge/ is a 404. */
export async function serveBadge(
	request: Request,
	url: URL,
	lookup: (pathname: string) => Promise<BadgeKind | null> = async () => null
): Promise<Response> {
	if (request.method !== 'GET' && request.method !== 'HEAD')
		return new Response(null, { status: 405, headers: { allow: 'GET, HEAD' } });
	if (url.pathname === '/badge/feedback.svg')
		return svgResponse(badgeSvg({ kind: 'feedback' }), 86_400);
	const kind = await lookup(url.pathname);
	if (kind) return svgResponse(badgeSvg(kind), 3600);
	return new Response('Not found', {
		status: 404,
		headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=300' }
	});
}

/** Finds an earned top-4 badge for /badge/top/<postId>/<board>.svg. */
export function topBadgeLookup(env: Env) {
	return async (pathname: string): Promise<BadgeKind | null> => {
		const named = parseTopBadgePath(pathname);
		if (!named) return null;
		return (await earnedBadge(env, named.postId, named.board))
			? { kind: 'top', board: named.board }
			: null;
	};
}
