// Signed-out visitors follow their device theme with no switch, and the landing page has no app
// navigation; members change the theme in Settings › Preferences.
import { expect, test } from '@playwright/test';
import { freshIdentity, hydrated, onboardAdult, signIn, useIdentity } from './helpers.ts';

test('signed out: System theme, no theme switch, landing without the app navigation', async ({
	page
}) => {
	await page.goto('/');
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'system');
	await expect(page.getByRole('radiogroup', { name: 'Theme' })).toHaveCount(0);
	await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(0);
	await expect(page.getByRole('link', { name: 'News', exact: true })).toHaveCount(0);
	await expect(
		page.getByRole('heading', { name: /Show what you.ve built/, level: 1 })
	).toBeVisible();
	await expect(page.getByRole('link', { name: 'Terms' })).toBeVisible();
	// No app navigation on any signed-out page, the sign-in page included.
	await page.goto('/signin');
	await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(0);
	await expect(page.getByRole('link', { name: 'Ship Friday', exact: true })).toHaveCount(0);
});

test('member: Settings › Preferences switches and remembers the theme', async ({
	page,
	context
}) => {
	const who = freshIdentity({ name: 'Theme Picker' });
	await useIdentity(context, who);
	await signIn(page);
	await onboardAdult(page, who.handle);
	await page.getByRole('button', { name: 'Skip for now' }).click();
	await expect(page).not.toHaveURL(/onboarding/);
	await page.goto('/settings/preferences');
	await hydrated(page);
	await page.getByRole('radio', { name: 'Paper' }).click();
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'paper');
	await page.reload();
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'paper');
	await expect(page.getByRole('radio', { name: 'Paper' })).toHaveAttribute('aria-checked', 'true');
});
