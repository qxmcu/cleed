// Security headers added to every response. Page CSP comes from SvelteKit (kit.csp with
// nonces); API and other non-HTML responses get a locked-down CSP of their own.
export const BASE_SECURITY_HEADERS: Readonly<Record<string, string>> = {
	'X-Content-Type-Options': 'nosniff',
	'Referrer-Policy': 'strict-origin-when-cross-origin',
	'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
	'Cross-Origin-Opener-Policy': 'same-origin',
	'Cross-Origin-Resource-Policy': 'same-origin',
	'X-Frame-Options': 'DENY',
	'Permissions-Policy':
		'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=(), browsing-topics=()'
};

export const API_CSP = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'";

export function applySecurityHeaders(response: Response): Response {
	// Some responses (e.g. from fetch or ASSETS) have immutable headers.
	let res = response;
	try {
		res.headers.set('X-Content-Type-Options', 'nosniff');
	} catch {
		res = new Response(response.body, response);
	}
	for (const [k, v] of Object.entries(BASE_SECURITY_HEADERS)) res.headers.set(k, v);
	const type = res.headers.get('content-type') ?? '';
	if (!type.includes('text/html') && !res.headers.has('Content-Security-Policy')) {
		res.headers.set('Content-Security-Policy', API_CSP);
	}
	return res;
}
