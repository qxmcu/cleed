// Key user flow 2: teen sign-up. DOB 14–17 → parent email → awaiting_parent (read-only) → email
// with a single-use 7-day link (dev outbox) → parent page → verification (development stub) →
// Approve → the teen continues onboarding with teen options hidden. Every consent box on the way
// starts unticked (Legal checkpoints 1–3 and 6).
import { expect, test } from '@playwright/test';
import { freshIdentity, hydrated, signIn, useIdentity } from './helpers.ts';
import { sql } from './d1.ts';

test('a teen signs up, the parent approves, and teen restrictions apply', async ({
	page,
	context,
	browser,
	baseURL
}) => {
	test.setTimeout(90_000);
	const who = freshIdentity();
	await useIdentity(context, who);
	await signIn(page);
	await expect(page).toHaveURL(/\/onboarding\/1$/);
	await hydrated(page);

	for (const name of [
		'This is my real date of birth',
		/I agree to the Terms of Service/,
		'I consent to Cleed using this data for these purposes'
	])
		await expect(page.getByRole('checkbox', { name })).not.toBeChecked();

	const year = String(new Date().getUTCFullYear() - 15);
	await page.getByLabel('Birth month').selectOption('01');
	await page.getByLabel('Birth year').selectOption(year);
	await page.getByRole('checkbox', { name: 'This is my real date of birth' }).check();
	await page.getByLabel('Handle').fill(who.handle);
	await page.getByLabel('Display name').fill('Teen Builder');
	const parentEmail = `parent_${who.handle}@example.test`;
	await page.getByLabel("Parent or guardian's email").fill(parentEmail);
	await page.getByRole('checkbox', { name: /I agree to the Terms of Service/ }).check();
	await page
		.getByRole('checkbox', { name: 'I consent to Cleed using this data for these purposes' })
		.check();
	await page.getByRole('button', { name: 'Continue' }).click();

	await expect(page).toHaveURL(/\/consent\/waiting$/);
	await expect(
		page.getByRole('heading', { name: "We've emailed your parent or guardian" })
	).toBeVisible();
	await expect(page.getByRole('button', { name: 'Resend email' })).toBeVisible();
	await page.goto('/');
	await expect(page.getByText(/Waiting for your parent or guardian/)).toBeVisible();

	const [mail] = sql<{ body: string }>(
		`SELECT body FROM email_outbox WHERE template = 'parent_consent_request' AND user_id = (SELECT id FROM users WHERE handle = '${who.handle}') ORDER BY rowid DESC LIMIT 1`
	);
	const link = /\/consent\/[A-Za-z0-9_-]+/.exec(mail!.body)![0];

	// The parent opens the link without a Cleed account.
	const parent = await browser.newContext({ baseURL });
	try {
		const p = await parent.newPage();
		await p.goto(link);
		await hydrated(p);
		await expect(
			p.getByRole('heading', { name: `@${who.handle} wants to join Cleed` })
		).toBeVisible();
		const guardian = p.getByRole('checkbox', {
			name: `I am the parent or lawful guardian of @${who.handle}`
		});
		const consent = p.getByRole('checkbox', {
			name: "I consent to Cleed processing my child's data as described above"
		});
		await expect(guardian).not.toBeChecked();
		await expect(consent).not.toBeChecked();
		await p.getByRole('button', { name: 'Approve' }).click();
		await expect(p.getByText(/Confirm you are the parent/)).toBeVisible();
		await guardian.check();
		await consent.check();
		await p.getByRole('checkbox', { name: 'Continue with verification' }).check();
		await p.getByRole('button', { name: 'Approve' }).click();
		await expect(p.getByText('Thanks, you can withdraw anytime at /legal/teens.')).toBeVisible();
		await p.goto(link);
		await expect(p.getByRole('heading', { name: 'This link has already been used' })).toBeVisible();
	} finally {
		await parent.close();
	}

	// The teen continues onboarding; adult-only choices are not offered.
	await page.goto('/');
	await expect(page).toHaveURL(/\/onboarding\/2$/);
	await expect(page.getByRole('checkbox', { name: /Show Mature posts/ })).toHaveCount(0);
	await expect(page.getByRole('checkbox', { name: /Learn from what I read/ })).toHaveCount(0);
	await expect(page.getByText('Mask swear words?')).toHaveCount(0);
});
