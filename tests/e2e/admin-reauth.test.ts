// Admin pages need an OAuth sign-in within the last 24 hours (src/lib/server/auth/admin-fresh.ts):
// an older admin session is sent to /reauth/admin and comes back to the page it asked for.
import { expect, test } from '@playwright/test';
import { d1, people, signInAs } from './seeded.ts';

test('an admin session older than 24 hours is asked to sign in again', async ({
	page,
	baseURL
}) => {
	const origin = new URL(baseURL!).origin;
	const [fresh, stale] = await people(['freshadm', 'staleadm'], {
		roles: { freshadm: 'admin', staleadm: 'admin' }
	});
	await signInAs(page.context(), origin, fresh!);
	expect((await page.request.get('/admin', { maxRedirects: 0 })).status()).toBe(200);

	const old = Date.now() - 25 * 3_600_000;
	d1(`UPDATE sessions SET created_at = ${old} WHERE user_id = '${stale!.id}'`);
	await page.context().clearCookies();
	await signInAs(page.context(), origin, stale!);
	const res = await page.request.get('/admin/queue', { maxRedirects: 0 });
	expect(res.status()).toBe(303);
	expect(res.headers()['location']).toBe('/reauth/admin?next=%2Fadmin%2Fqueue');
	const api = await page.request.get('/api/admin/metrics');
	expect(api.status()).toBe(401);
	expect((await api.json()).error.code).toBe('reauth_required');
	await page.goto('/admin/queue');
	await expect(page.getByRole('heading', { name: 'Sign in again for admin tools' })).toBeVisible();
});
