import { expect, test } from '@playwright/test';

test.describe('security headers and CSRF', () => {
	test('pages get a nonce CSP with no unsafe-inline, plus hardening headers', async ({
		request
	}) => {
		const res = await request.get('/');
		const h = res.headers();
		const csp = h['content-security-policy'] ?? '';
		expect(csp).toMatch(/script-src[^;]*'nonce-[^']+'/);
		expect(csp).not.toContain('unsafe-inline');
		expect(csp).toContain("frame-ancestors 'none'");
		expect(csp).toContain("object-src 'none'");
		expect(h['x-content-type-options']).toBe('nosniff');
		expect(h['x-frame-options']).toBe('DENY');
		expect(h['referrer-policy']).toBe('strict-origin-when-cross-origin');
	});

	test('API responses get a locked-down CSP', async ({ request }) => {
		const res = await request.get('/api/health');
		expect(res.headers()['content-security-policy']).toBe(
			"default-src 'none'; frame-ancestors 'none'; base-uri 'none'"
		);
	});

	test('sets the CSRF cookie as HttpOnly, Secure, SameSite=Lax', async ({ request }) => {
		const res = await request.get('/');
		const setCookie =
			res.headersArray().find((x) => x.name.toLowerCase() === 'set-cookie')?.value ?? '';
		expect(setCookie).toMatch(/__Host-cleed_csrf=/);
		expect(setCookie).toMatch(/HttpOnly/i);
		expect(setCookie).toMatch(/Secure/i);
		expect(setCookie).toMatch(/SameSite=Lax/i);
	});

	test('a write without the CSRF token is refused', async ({ request }) => {
		await request.get('/');
		const res = await request.post('/api/health', { data: {} });
		expect(res.status()).toBe(403);
		expect((await res.json()).error.code).toBe('csrf');
	});

	test('a write with the CSRF token gets past the check', async ({ request, baseURL }) => {
		await request.get('/');
		const { cookies } = await request.storageState();
		const token = cookies.find((c) => c.name === '__Host-cleed_csrf')?.value;
		expect(token).toBeTruthy();
		const res = await request.post('/api/health', {
			data: {},
			headers: { 'x-csrf-token': token!, origin: new URL(baseURL!).origin }
		});
		// No POST /api/health route exists, so passing CSRF lands on the API's 404.
		expect(res.status()).toBe(404);
		expect((await res.json()).error.code).toBe('not_found');
	});

	test('a cross-origin write is refused even with the token', async ({ request }) => {
		await request.get('/');
		const { cookies } = await request.storageState();
		const token = cookies.find((c) => c.name === '__Host-cleed_csrf')?.value ?? '';
		const res = await request.post('/api/health', {
			data: {},
			headers: { 'x-csrf-token': token, origin: 'https://evil.example' }
		});
		expect(res.status()).toBe(403);
	});
});
