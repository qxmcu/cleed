// Key user flow 1: adult sign-up. /signin → provider → OAuth (state + PKCE, stub provider) →
// /onboarding/1 → steps 2–5 → status active → first post page → notifications prompt.
import { expect, test } from '@playwright/test';
import { freshIdentity, onboardAdult, signIn, useIdentity } from './helpers.ts';

test('adult signs up, onboards and lands on their first post with the push prompt', async ({
	page,
	context
}) => {
	const who = freshIdentity({
		repos: [
			{
				name: 'weather-cli',
				description: 'Rain alerts in the terminal',
				size: 120,
				language: 'Rust'
			}
		]
	});
	await useIdentity(context, who);
	await signIn(page);
	await onboardAdult(page, who.handle, { importRepo: true });

	// Step 5: say hi (the imported build could be launched instead).
	await page.getByRole('button', { name: 'Say hi' }).click();
	await page.getByLabel('Say hi').fill('Hi, I build weather tools for Kerala.');
	await page.getByRole('button', { name: 'Post', exact: true }).click();

	await expect(page).toHaveURL(/\/p\/[0-9A-Z]{26}\/[^?]*\?welcome=1$/);
	await expect(page.getByText('Hi, I build weather tools for Kerala.')).toBeVisible();
	await expect(
		page.getByRole('dialog', { name: 'Want to know when someone gives feedback?' })
	).toBeVisible();
	await page.getByRole('button', { name: 'Not now' }).click();

	// The account is active: home shows the signed-in feed, and onboarding is closed.
	await page.goto('/');
	await expect(page.getByRole('navigation', { name: 'Feeds' })).toBeVisible();
	await page.goto('/onboarding/2');
	await expect(page).toHaveURL(/\/$/);
});

test('cancelling at the provider returns to sign-in with a message', async ({ page, context }) => {
	await useIdentity(context, freshIdentity({ cancel: true }));
	await signIn(page);
	await expect(page).toHaveURL(/\/signin\?error=cancelled/);
	await expect(page.getByRole('alert')).toBeVisible();
});
