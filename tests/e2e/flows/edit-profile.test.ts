import { expect, test } from '@playwright/test';
import { freshIdentity, hydrated, onboardAdult, signIn, useIdentity } from './helpers.ts';

test('Edit profile opens settings and saves a display name', async ({ page, context }) => {
	const who = freshIdentity();
	await useIdentity(context, who);
	await signIn(page);
	await onboardAdult(page, who.handle);
	await page.getByRole('button', { name: 'Skip for now' }).click();
	await expect(page).not.toHaveURL(/\/onboarding\//);

	await page.goto(`/@${who.handle}`);
	await hydrated(page);
	await page.getByRole('link', { name: 'Edit profile' }).click();
	await expect(page).toHaveURL(/\/settings\/profile$/);
	const displayName = page.getByLabel('Display name');
	await expect(displayName).toHaveValue('Test Builder');

	await page
		.getByRole('region', { name: 'Experience', exact: true })
		.getByRole('button', { name: '+ Add' })
		.click();
	const careerForm = page.getByRole('dialog');
	await expect(careerForm.getByLabel('Employment type')).toHaveValue('');
	await expect(careerForm.getByLabel('Location', { exact: true })).toHaveValue('');
	await page.keyboard.press('Escape');
	await expect(careerForm).not.toBeVisible();

	await displayName.fill('Updated Builder');
	await page
		.locator('.field')
		.filter({ has: displayName })
		.getByRole('button', { name: 'Save' })
		.click();
	await expect(page.getByRole('status').filter({ hasText: 'Saved' })).toBeVisible();
	await page.getByRole('link', { name: 'View your profile' }).click();
	await expect(page.getByRole('heading', { name: 'Updated Builder' })).toBeVisible();
});
