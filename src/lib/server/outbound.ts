// Every request Cleed makes to an outside service goes through here.
// In development and tests (APP_ENV=development with STUB_ORIGIN set) the URL is rewritten to
// the local stub server as <STUB_ORIGIN>/<host><path>, so no test ever reaches a real provider.
// Production ignores STUB_ORIGIN.
type OutboundEnv = { APP_ENV: string; STUB_ORIGIN?: string };

export function outboundUrl(env: OutboundEnv, url: string): string {
	if (env.APP_ENV !== 'development' || !env.STUB_ORIGIN) return url;
	const u = new URL(url);
	return `${env.STUB_ORIGIN.replace(/\/$/, '')}/${u.host}${u.pathname}${u.search}`;
}

export function outboundFetch(
	env: OutboundEnv,
	url: string,
	init: RequestInit = {},
	timeoutMs = 5000
): Promise<Response> {
	return fetch(outboundUrl(env, url), {
		...init,
		headers: { 'user-agent': 'cleed (+https://cleed.qxmcu.workers.dev)', ...init.headers },
		signal: AbortSignal.timeout(timeoutMs)
	});
}
