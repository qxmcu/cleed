// /verify-builder and Settings › Connections › repos for a Member signed in with Google.
import { expect, test } from '@playwright/test';
import { freshIdentity, hydrated, onboardAdult, signIn, useIdentity } from './helpers.ts';

test('a Member sees every way to become a Builder and can get a bio code', async ({
	page,
	context
}) => {
	const who = freshIdentity({ name: 'Verify Me' });
	await useIdentity(context, who);
	await signIn(page, 'Google');
	await onboardAdult(page, who.handle);
	await page.getByRole('button', { name: 'Skip for now' }).click();
	await expect(page).not.toHaveURL(/onboarding/);
	await page.goto('/verify-builder');
	await hydrated(page);
	await expect(page.getByRole('heading', { name: 'Become a Builder' })).toBeVisible();
	for (const h of [
		'GitHub or GitLab',
		'Behance, Dribbble or itch.io',
		'Personal site',
		'Manual review'
	])
		await expect(page.getByRole('heading', { name: h })).toBeVisible();
	await page.getByLabel('Profile address').fill('https://www.behance.net/verifyme');
	await page.getByRole('button', { name: 'Get my code' }).click();
	await expect(page.locator('.code code')).toHaveText(/^cleed-[2-9A-Z]{4}$/);
	const check = page.getByRole('button', { name: 'Check now' });
	await expect(check).toBeDisabled();
	await page.getByText('Cleed will read your public profile page once').click();
	await check.click();
	await expect(page.getByText(/You’ll get a bell within 15 minutes/).first()).toBeVisible();

	await page.goto('/settings/connections');
	await expect(page.getByRole('heading', { name: 'GitHub and GitLab repos' })).toBeVisible();
	await expect(page.getByRole('link', { name: 'Check GitHub repos' })).toBeVisible();
	const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
	expect(overflow).toBe(false);
});
