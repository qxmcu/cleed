// CSRF protection for every write: a random token in an HttpOnly __Host- cookie that the
// page also receives through server-rendered data. Writes must send it back in the
// x-csrf-token header (or a _csrf form field) and come from our own origin.
// Phase 2 binds the token to the session.
import { errors } from './errors.ts';

export const CSRF_COOKIE = '__Host-cleed_csrf';
export const CSRF_HEADER = 'x-csrf-token';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function newCsrfToken(): string {
	const bytes = new Uint8Array(32);
	crypto.getRandomValues(bytes);
	return btoa(String.fromCharCode(...bytes))
		.replaceAll('+', '-')
		.replaceAll('/', '_')
		.replace(/=+$/, '');
}

/** Header form of the cookie (the __Host- prefix requires Secure, Path=/ and no Domain). */
export function csrfCookie(token: string): string {
	return `${CSRF_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Secure`;
}

export function timingSafeEqual(a: string, b: string): boolean {
	const enc = new TextEncoder();
	const x = enc.encode(a);
	const y = enc.encode(b);
	let diff = x.length ^ y.length;
	for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
	return diff === 0;
}

/**
 * Throws a 403 unless a state-changing request carries a matching token and an allowed origin.
 * `submitted` is the header value, or the form field for form posts.
 */
export function assertCsrf(opts: {
	method: string;
	origin: string | null;
	expectedOrigin: string;
	cookieToken: string | undefined;
	submitted: string | null | undefined;
}): void {
	if (SAFE_METHODS.has(opts.method.toUpperCase())) return;
	if (opts.origin !== null && opts.origin !== opts.expectedOrigin) throw errors.csrf();
	if (!opts.cookieToken || !opts.submitted) throw errors.csrf();
	if (!timingSafeEqual(opts.cookieToken, opts.submitted)) throw errors.csrf();
}
