// cleed.fyi is the main address. The Worker's old workers.dev address answers every request
// with a permanent redirect to the same path on cleed.fyi, except /api/health (kept for uptime
// checks). Done in Worker code because Cleed's API token has no Zone permissions for rules.
export const LEGACY_HOST = 'cleed.qxmcu.workers.dev';

export function legacyRedirect(url: URL, method: string, publicOrigin: string): Response | null {
	if (url.hostname !== LEGACY_HOST || url.pathname === '/api/health') return null;
	let target: URL;
	try {
		target = new URL(publicOrigin);
	} catch {
		return null;
	}
	if (target.hostname === LEGACY_HOST) return null;
	const location = `${target.origin}${url.pathname}${url.search}`;
	// 301 for page loads; 308 keeps the method and body for anything that writes.
	const status = method === 'GET' || method === 'HEAD' ? 301 : 308;
	return new Response(null, { status, headers: { location, 'cache-control': 'max-age=86400' } });
}
