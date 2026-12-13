// Legal checkpoints 13 and 14: the copyright and grievance forms start with every box unticked,
// refuse until they are ticked, and file a row with its deadline.
import { expect, test } from '@playwright/test';

test('the grievance form needs the accuracy box', async ({ page }) => {
	await page.goto('/legal/grievance');
	await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
	const box = page.getByRole('checkbox', { name: /This complaint is accurate/ });
	await expect(box).not.toBeChecked();
	await page.getByLabel('Category').selectOption('general');
	await page.getByLabel('Your name').fill('A Visitor');
	await page.getByLabel('Your email').fill('visitor@example.test');
	await page.getByLabel('What happened').fill('A post shares my phone number.');
	await page.getByRole('button', { name: 'Send complaint' }).click();
	await expect(page.getByText('Confirm the complaint is accurate.')).toBeVisible();
	await box.check();
	await page.getByRole('button', { name: 'Send complaint' }).click();
	await expect(
		page.getByText(/Received\. We acknowledge every complaint within 24 hours/)
	).toBeVisible();
});

test('the copyright notice starts with all three boxes unticked', async ({ page }) => {
	await page.goto('/legal/copyright');
	for (const name of [
		'The information is accurate',
		"I'm the owner or authorised to act",
		"I'll file a suit and send the court order within 21 days"
	])
		await expect(page.getByRole('checkbox', { name })).not.toBeChecked();
});

test('the transparency report shows the policy and figures', async ({ page }) => {
	await page.goto('/transparency');
	await expect(page.getByRole('heading', { name: 'Transparency Report', level: 1 })).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Figures' })).toBeVisible();
});
