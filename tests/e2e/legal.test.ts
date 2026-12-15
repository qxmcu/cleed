// Policy pages: index, each page with its draft banner and version, What changed, and the links
// from the sign-in page and footer, in both themes with no horizontal overflow.
import { expect, test } from '@playwright/test';

const PAGES = ['terms', 'privacy', 'guidelines', 'grievance', 'cookies', 'teens'];

for (const theme of ['dark', 'paper'] as const) {
	test(`policy pages render in ${theme}`, async ({ page, context, baseURL }) => {
		await context.addCookies([{ name: 'cleed_theme', value: theme, url: baseURL! }]);
		await page.goto('/legal');
		await expect(page.getByRole('heading', { name: 'Policies', level: 1 })).toBeVisible();
		expect(await page.locator('main li a[href^="/legal/"]').count()).toBe(17);
		for (const slug of PAGES) {
			await page.goto(`/legal/${slug}`);
			await expect(page.getByText('DRAFT — needs legal review')).toBeVisible();
			await expect(page.getByText(/Version 1\.\d · Effective \d{1,2} December 2026/)).toBeVisible();
			expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(
				false
			);
		}
		await page.getByRole('link', { name: 'What changed' }).click();
		await expect(page.getByRole('heading', { name: 'What changed' })).toBeVisible();
		await expect(page.getByText('First draft.')).toBeVisible();
		await page.goto('/promises');
		await expect(page.getByRole('heading', { name: 'Promises', level: 1 })).toBeVisible();
		expect((await page.goto('/legal/nope'))?.status()).toBe(404);
	});
}

test('sign-in and footer link to Terms and Privacy', async ({ page }) => {
	await page.goto('/signin');
	await page.getByRole('link', { name: 'Terms' }).first().click();
	await expect(page.getByRole('heading', { name: 'Terms of Service' })).toBeVisible();
	await page.goto('/');
	await page.getByRole('contentinfo').getByRole('link', { name: 'Privacy' }).click();
	await expect(page.getByRole('heading', { name: 'Privacy Notice' })).toBeVisible();
	const res = await page.request.get('/.well-known/security.txt');
	expect(await res.text()).toContain('Contact: https://github.com/qxmcu/cleed/security');
});
