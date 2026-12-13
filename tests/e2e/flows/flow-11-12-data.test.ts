// Key user flows 11 and 12: export data and delete account, each after a fresh sign-in with a
// linked provider (Legal checkpoint 16). The export ZIP is built in the browser from the 7-day
// link; deletion signs out everywhere, signing in again offers Cancel deletion.
import { expect, test } from '@playwright/test';
import { freshIdentity, hydrated, onboardAdult, signIn, useIdentity } from './helpers.ts';
import { sql } from './d1.ts';

test('export: re-sign-in, request, bell, and the ZIP downloads', async ({ page, context }) => {
	test.setTimeout(90_000);
	const who = freshIdentity();
	await useIdentity(context, who);
	await signIn(page);
	await onboardAdult(page, who.handle);
	await page.getByLabel('Say hi').fill('Hello from the export test.');
	await page.getByRole('button', { name: 'Post', exact: true }).click();
	await page
		.getByRole('dialog', { name: 'Before you post' })
		.getByRole('button', { name: 'I understand' })
		.click();
	await expect(page).toHaveURL(/\/p\//);

	await page.goto('/settings/data');
	await hydrated(page);
	await page.getByRole('link', { name: 'Continue with GitHub' }).click();
	await expect(page).toHaveURL(/\/settings\/data\?reauth=ok$/);
	await hydrated(page);
	await page.getByRole('button', { name: 'Request export' }).click();
	await expect(page.getByText('Your export is ready.')).toBeVisible();
	await page.getByRole('link', { name: 'Open the download page' }).click();
	await hydrated(page);
	const download = page.waitForEvent('download');
	await page.getByRole('button', { name: 'Download ZIP' }).click();
	expect((await download).suggestedFilename()).toMatch(
		new RegExp(`^cleed-${who.handle}-.*\\.zip$`)
	);
	await expect(page.getByText('Your download has started.')).toBeVisible();

	await page.goto('/notifications');
	await expect(page.getByText('Your data export is ready')).toBeVisible();
	// The consent list shows what was given, with versions, and Withdraw only on optional ones.
	await page.goto('/settings/data');
	await expect(page.locator('strong', { hasText: 'Terms of Service' })).toBeVisible();
	await expect(page.getByText(/v1\.0 · given/).first()).toBeVisible();
});

test('delete: re-sign-in, type the handle, signed out, then cancel on the next sign-in', async ({
	page,
	context
}) => {
	test.setTimeout(90_000);
	const who = freshIdentity();
	await useIdentity(context, who);
	await signIn(page);
	await onboardAdult(page, who.handle);
	await page.getByRole('button', { name: /skip/i }).last().click();
	await expect(page).not.toHaveURL(/\/onboarding\//);

	await page.goto('/settings/delete');
	await hydrated(page);
	await page.getByRole('link', { name: 'Continue with GitHub' }).click();
	await expect(page).toHaveURL(/\/settings\/delete\?reauth=ok$/);
	await hydrated(page);
	const button = page.getByRole('button', { name: 'Delete my account' });
	await expect(button).toBeDisabled();
	await page.getByLabel('Type your handle to confirm').fill(who.handle);
	await button.click();
	await page.getByRole('dialog').getByRole('button', { name: 'Delete account' }).click();
	await expect(page).toHaveURL(/\/$/);
	await expect(page.getByRole('link', { name: 'Sign in' }).first()).toBeVisible();
	const [row] = sql<{ status: string }>(`SELECT status FROM users WHERE handle = '${who.handle}'`);
	expect(row!.status).toBe('deleting');

	await signIn(page);
	await expect(page).toHaveURL(/\/settings\/delete$/);
	await page.getByRole('button', { name: 'Cancel deletion' }).click();
	await expect(page).toHaveURL(/\/$/);
	const [after] = sql<{ status: string }>(
		`SELECT status FROM users WHERE handle = '${who.handle}'`
	);
	expect(after!.status).toBe('active');
});
