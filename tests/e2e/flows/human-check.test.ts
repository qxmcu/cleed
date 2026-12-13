// Ad blockers vs the human check. Sign-in has no Turnstile at all; the first post runs it
// fail-open. The app's stand-in widget (/dev/turnstile-stub) plays Turnstile in tests; blocking
// that URL acts out an ad blocker blocking challenges.cloudflare.com.
import { expect, test, type Page } from '@playwright/test';
import { freshIdentity, hydrated, onboardAdult, signIn, useIdentity } from './helpers.ts';

const NOTE =
	'Your ad blocker is blocking our human check. It still works, but allowing challenges.cloudflare.com helps.';

async function newMember(page: Page) {
	const who = freshIdentity({ name: 'Human Check' });
	await useIdentity(page.context(), who);
	await signIn(page);
	await onboardAdult(page, who.handle);
	return who;
}

test('sign-in works with Turnstile blocked: no widget, no error', async ({ page }) => {
	await page.route('**/challenges.cloudflare.com/**', (r) => r.abort());
	await page.route('**/dev/turnstile-stub', (r) => r.abort());
	await page.goto('/signin');
	await hydrated(page);
	await expect(page.locator('script[src*="turnstile"]')).toHaveCount(0);
	await expect(page.locator('iframe')).toHaveCount(0);
	await newMember(page);
	await expect(page).toHaveURL(/\/onboarding\/5$/);
});

test('first post with the widget blocked: a calm note, then posted and held for review', async ({
	page
}) => {
	await page.route('**/dev/turnstile-stub', (r) => r.abort());
	await newMember(page);
	await page.getByRole('button', { name: 'Skip for now' }).click();
	await expect(page).not.toHaveURL(/onboarding/);

	await page.goto('/new');
	await hydrated(page);
	await expect(page.getByText(NOTE)).toBeVisible({ timeout: 8000 });
	await expect(page.getByRole('alert')).toHaveCount(0);
	await page.getByLabel('Body').fill('Hello from behind an ad blocker.');
	await page.getByRole('group', { name: 'Flair' }).getByRole('button', { name: 'Ask' }).click();
	await page.getByRole('button', { name: 'Post', exact: true }).last().click(); // not the type tab
	await page.getByRole('button', { name: 'I understand' }).click();
	await expect(page.getByText('Your post is waiting for a quick review.')).toBeVisible();
	await expect(page).toHaveURL(/\/p\/[0-9A-Z]{26}\//);
	await expect(page.getByText(/^Held for review\./)).toBeVisible();
});

test('first post with a valid token: no note, posted live', async ({ page }) => {
	await newMember(page);
	await page.getByLabel('Say hi').fill('Hello, the check passed.');
	await page.getByRole('button', { name: 'Post', exact: true }).click();
	await page.getByRole('button', { name: 'I understand' }).click();
	await expect(page).toHaveURL(/\?welcome=1$/);
	await expect(page.getByText(/^Held for review\./)).toHaveCount(0);
	await expect(page.getByText(NOTE)).toHaveCount(0);
	await expect(page.getByText('Hello, the check passed.')).toBeVisible();
});
