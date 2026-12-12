// Key user flow 3: link a second provider. Settings › Sign-in methods › Link → OAuth → refused
// with "That account is already a separate Cleed account" when that provider ID belongs to
// another account; otherwise added, listed, and announced in the bell (the security email is
// covered by tests/api/auth.test.ts).
import { expect, test, type Browser } from '@playwright/test';
import { freshIdentity, onboardAdult, signIn, useIdentity, type StubIdentity } from './helpers.ts';

async function signUp(
	browser: Browser,
	provider: 'GitHub' | 'Google',
	who: StubIdentity & { handle: string }
) {
	const context = await browser.newContext();
	const page = await context.newPage();
	await useIdentity(context, who);
	await signIn(page, provider);
	await onboardAdult(page, who.handle);
	await page.getByRole('button', { name: 'Skip for now' }).click();
	await expect(page).toHaveURL(/\/$/);
	return { context, page };
}

test('links Google, refuses an identity that belongs to another account, guards the last one', async ({
	browser
}) => {
	const taken = freshIdentity();
	const other = await signUp(browser, 'Google', taken);
	await other.context.close();

	const { context, page } = await signUp(browser, 'GitHub', freshIdentity());
	await page.goto('/settings/sign-in');
	await expect(page.getByRole('heading', { name: 'Sign-in methods' })).toBeVisible();
	// Only one method: it can't be unlinked, and the tip shows.
	await expect(page.getByRole('button', { name: 'Unlink' })).toBeDisabled();
	await expect(page.getByText('Link a second method so you’re never locked out.')).toBeVisible();

	// Linking a Google account that is already its own Cleed account is refused.
	await useIdentity(context, taken);
	await page.getByRole('link', { name: 'Link Google' }).click();
	await expect(page).toHaveURL(/\/settings\/sign-in\?error=taken/);
	await expect(page.getByRole('alert')).toHaveText(
		'That account is already a separate Cleed account.'
	);

	// A fresh Google account links.
	await useIdentity(context, freshIdentity());
	await page.getByRole('link', { name: 'Link Google' }).click();
	await expect(page).toHaveURL(/\/settings\/sign-in\?linked=google/);
	await expect(page.getByRole('status').filter({ hasText: 'Google is linked' })).toBeVisible();
	await expect(page.getByRole('listitem').filter({ hasText: 'Google' })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Unlink' }).first()).toBeEnabled();

	await page.goto('/notifications');
	await expect(
		page.getByRole('link', { name: /A sign-in method was linked to your account/ })
	).toBeVisible();

	// Unlinking Google again leaves GitHub as the only, protected method.
	await page.goto('/settings/sign-in');
	await page
		.getByRole('listitem')
		.filter({ hasText: 'Google' })
		.getByRole('button', { name: 'Unlink' })
		.click();
	await page.getByRole('dialog').getByRole('button', { name: 'Unlink' }).click();
	await expect(page.getByRole('listitem').filter({ hasText: 'Google' })).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'Unlink' })).toBeDisabled();
	await context.close();
});
