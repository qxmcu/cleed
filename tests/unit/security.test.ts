import { describe, expect, it, vi } from 'vitest';
import { assertCsrf, csrfCookie, newCsrfToken, timingSafeEqual } from '#lib/server/csrf.ts';
import { ApiError, errors, toErrorResponse } from '#lib/server/errors.ts';
import { API_CSP, applySecurityHeaders } from '#lib/server/headers.ts';
import { enforceRateLimit } from '#lib/server/ratelimit.ts';
import { decrypt, encrypt } from '#lib/server/crypto.ts';

const ORIGIN = 'https://cleed.qxmcu.workers.dev';

describe('CSRF', () => {
	const token = newCsrfToken();
	const base = { origin: ORIGIN, expectedOrigin: ORIGIN, cookieToken: token };

	it('makes 256-bit url-safe tokens', () => {
		expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
		expect(newCsrfToken()).not.toBe(token);
	});
	it('lets safe methods through without a token', () => {
		expect(() =>
			assertCsrf({ ...base, method: 'GET', cookieToken: undefined, submitted: null })
		).not.toThrow();
	});
	it('accepts a write with the matching token from our origin', () => {
		expect(() => assertCsrf({ ...base, method: 'POST', submitted: token })).not.toThrow();
	});
	it.each(['POST', 'PUT', 'PATCH', 'DELETE'])('rejects %s without a token', (method) => {
		expect(() => assertCsrf({ ...base, method, submitted: null })).toThrow(ApiError);
	});
	it('rejects a wrong token', () => {
		expect(() => assertCsrf({ ...base, method: 'POST', submitted: newCsrfToken() })).toThrow(
			/out of date/
		);
	});
	it('rejects a missing cookie', () => {
		expect(() =>
			assertCsrf({ ...base, method: 'POST', cookieToken: undefined, submitted: token })
		).toThrow();
	});
	it('rejects another origin even with a valid token', () => {
		expect(() =>
			assertCsrf({ ...base, method: 'POST', origin: 'https://evil.example', submitted: token })
		).toThrow();
	});
	it('sets an HttpOnly, Secure, SameSite=Lax, __Host- cookie', () => {
		const c = csrfCookie(token);
		expect(c).toMatch(/^__Host-cleed_csrf=/);
		expect(c).toContain('HttpOnly');
		expect(c).toContain('SameSite=Lax');
		expect(c).toContain('Secure');
		expect(c).toContain('Path=/');
		expect(c).not.toContain('Domain=');
	});
	it('compares in constant time and handles different lengths', () => {
		expect(timingSafeEqual('abc', 'abc')).toBe(true);
		expect(timingSafeEqual('abc', 'abd')).toBe(false);
		expect(timingSafeEqual('abc', 'abcd')).toBe(false);
	});
});

describe('error responses', () => {
	it('uses {error:{code,message}} with the right status', async () => {
		const res = toErrorResponse(errors.notFound(), 'e1');
		expect(res.status).toBe(404);
		expect(await res.json()).toEqual({
			error: { code: 'not_found', message: 'This page wandered off.' }
		});
	});
	it('adds Retry-After on 429', () => {
		const res = toErrorResponse(errors.tooManyRequests(30), 'e1');
		expect(res.status).toBe(429);
		expect(res.headers.get('Retry-After')).toBe('30');
	});
	it('never leaks internals on unexpected errors', async () => {
		const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
		const res = toErrorResponse(new Error('D1_ERROR: secret table detail'), 'err-123');
		const body = await res.json();
		expect(res.status).toBe(500);
		expect(JSON.stringify(body)).not.toContain('secret');
		expect(body).toEqual({
			error: {
				code: 'internal',
				message: "Something broke on our side. It's been logged.",
				errorId: 'err-123'
			}
		});
		spy.mockRestore();
	});
});

describe('security headers', () => {
	it('adds nosniff, HSTS, frame and referrer rules', () => {
		const res = applySecurityHeaders(
			new Response('{}', { headers: { 'content-type': 'application/json' } })
		);
		expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
		expect(res.headers.get('Strict-Transport-Security')).toContain('max-age=');
		expect(res.headers.get('X-Frame-Options')).toBe('DENY');
		expect(res.headers.get('Referrer-Policy')).toBe('strict-origin-when-cross-origin');
		expect(res.headers.get('Content-Security-Policy')).toBe(API_CSP);
	});
	it('leaves page CSP to SvelteKit', () => {
		const res = applySecurityHeaders(
			new Response('<p>', {
				headers: { 'content-type': 'text/html', 'Content-Security-Policy': "script-src 'nonce-x'" }
			})
		);
		expect(res.headers.get('Content-Security-Policy')).toBe("script-src 'nonce-x'");
	});
	it('copies responses whose headers are immutable', () => {
		const frozen = new Response('x');
		const orig = frozen.headers.set.bind(frozen.headers);
		let calls = 0;
		frozen.headers.set = (...a: [string, string]) => {
			if (calls++ === 0) throw new TypeError('immutable');
			return orig(...a);
		};
		expect(applySecurityHeaders(frozen).headers.get('X-Frame-Options')).toBe('DENY');
	});
});

describe('rate limits', () => {
	it('passes under the limit and throws 429 over it', async () => {
		let n = 0;
		const limiter = { limit: async () => ({ success: ++n <= 2 }) };
		await enforceRateLimit(limiter, 'ip:1');
		await enforceRateLimit(limiter, 'ip:1');
		await expect(enforceRateLimit(limiter, 'ip:1')).rejects.toMatchObject({
			status: 429,
			code: 'rate_limited'
		});
	});
	it('passes the namespaced key to the binding', async () => {
		const limit = vi.fn(async () => ({ success: true }));
		await enforceRateLimit({ limit }, 'user:abc');
		expect(limit).toHaveBeenCalledWith({ key: 'user:abc' });
	});
});

describe('field encryption', () => {
	const key = btoa(String.fromCharCode(...new Uint8Array(32).map((_, i) => i)));
	it('round-trips and uses a fresh IV each time', async () => {
		const a = await encrypt('asha@example.com', key);
		const b = await encrypt('asha@example.com', key);
		expect(a).not.toBe(b);
		expect(a).not.toContain('asha');
		expect(await decrypt(a, key)).toBe('asha@example.com');
	});
	it('fails on tampered ciphertext', async () => {
		const c = await encrypt('x', key);
		const tampered = c.slice(0, -2) + (c.endsWith('A') ? 'BB' : 'AA');
		await expect(decrypt(tampered, key)).rejects.toThrow();
	});
	it('rejects a key that is not 32 bytes', async () => {
		await expect(encrypt('x', btoa('short'))).rejects.toThrow(/32 bytes/);
	});
});
