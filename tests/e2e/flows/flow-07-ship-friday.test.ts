// Key user flow 7 (Ship Friday, IST). The board explains the rules, tracks a Builder's helpful
// reviews this week and, while entries are open (Friday 00:00 – Sunday 23:59 IST), enters
// their next build by itself. Ranking and the Monday job are covered in tests/api/ship-friday.
import { expect, test, type Browser, type Page } from '@playwright/test';
import { freshIdentity, hydrated, onboardAdult, signIn, useIdentity } from './helpers.ts';

const repo = (name: string) => ({
	name,
	description: 'A small tool',
	size: 300,
	pushed_at: new Date().toISOString(),
	language: 'TypeScript'
});

async function builder(browser: Browser, name: string) {
	const context = await browser.newContext();
	const page = await context.newPage();
	const who = freshIdentity({ name, repos: [repo(name.toLowerCase().replace(/\W+/g, '-'))] });
	await useIdentity(context, who);
	await signIn(page);
	await onboardAdult(page, who.handle);
	await page.getByLabel('Say hi').fill(`Hello, I am ${who.handle}.`);
	await page.getByRole('button', { name: 'Post', exact: true }).click();
	await page.getByRole('button', { name: 'I understand' }).click();
	await expect(page).toHaveURL(/\?welcome=1$/);
	await page.getByRole('button', { name: 'Not now' }).click();
	return { context, page, who };
}

async function postBuild(page: Page, name: string) {
	await page.goto('/new?type=build');
	await hydrated(page);
	await page.getByLabel('Build name').fill(name);
	await page.getByLabel('One-liner').fill(`${name} does one small thing well`);
	await page.getByLabel('Description').fill(`Notes on ${name}.`);
	await page.getByRole('button', { name: 'Post build' }).click();
	// A new build's page asks about the leaderboard (Discover builds); this flow says Not now.
	await page
		.getByRole('dialog', { name: 'Post this on the leaderboard?' })
		.getByRole('button', { name: 'Not now' })
		.click();
	await expect(page).toHaveURL(/\/b\/[0-9A-Z]{26}\//);
	return page.url();
}

async function fullReview(page: Page, url: string, note: string) {
	await page.goto(url);
	await hydrated(page);
	await page.getByRole('button', { name: 'Give feedback' }).click();
	const dialog = page.getByRole('dialog');
	await dialog.getByRole('button', { name: 'Full review' }).click();
	for (const legend of ['Idea', 'Design', 'Execution', 'Usefulness'])
		await dialog.getByRole('group', { name: legend }).getByRole('radio', { name: '4' }).check();
	await dialog.getByRole('radio', { name: 'Yes' }).check();
	await dialog
		.getByLabel('What works')
		.fill(`The first screen is clear and quick to use, ${note}.`);
	await dialog
		.getByLabel("What I'd change")
		.fill(`A short example in the readme would help new people, ${note}.`);
	await dialog.getByRole('button', { name: 'Give feedback' }).click();
	await expect(dialog.getByText('Thanks! The builder will see it now.')).toBeVisible();
}

async function markHelpful(page: Page, url: string) {
	await page.goto(url);
	await hydrated(page);
	await page.getByRole('button', { name: 'Mark helpful' }).click();
	await expect(page.getByRole('button', { name: 'Helpful', exact: true })).toBeVisible();
}

test('signed out: the rules, a sign-in button and the first-week empty state', async ({ page }) => {
	await page.goto('/ship-friday');
	await expect(page.getByRole('heading', { name: 'Ship Friday', level: 1 })).toBeVisible();
	await expect(page.getByRole('heading', { name: 'How to enter' })).toBeVisible();
	await expect(page.getByRole('link', { name: 'Sign in to take part' })).toBeVisible();
	const res = await page.goto('/ship-friday/not-a-week');
	expect(res?.status()).toBe(404);
});

test('2 helpful reviews this week → eligible → the next build enters while entries are open', async ({
	browser
}) => {
	test.setTimeout(90_000);
	const a = await builder(browser, 'Flow Seven A');
	const b = await builder(browser, 'Flow Seven B');
	const c = await builder(browser, 'Flow Seven C');
	const aUrl = await postBuild(a.page, 'Lantern');
	const bUrl = await postBuild(b.page, 'Compass');

	await c.page.goto('/ship-friday');
	await expect(c.page.getByText('0 of 2 helpful reviews this week.')).toBeVisible();

	await fullReview(c.page, aUrl, 'one');
	await markHelpful(a.page, aUrl);
	await c.page.goto('/ship-friday');
	await expect(c.page.getByText('1 of 2 helpful reviews this week.')).toBeVisible();

	await fullReview(c.page, bUrl, 'two');
	await markHelpful(b.page, bUrl);
	await c.page.goto('/ship-friday');
	await expect(c.page.getByText(/You’re eligible: 2 helpful reviews this week/)).toBeVisible();

	const open = await c.page.getByText('Post a build to enter.').isVisible();
	if (open) {
		const sextant = await postBuild(c.page, 'Sextant');
		await c.page.goto('/ship-friday');
		await expect(c.page.getByText('You’re in this week.')).toBeVisible();
		await expect(
			c.page
				.getByRole('list', { name: 'This week’s entries' })
				.locator(`a[href="${new URL(sextant).pathname}"]`)
		).toBeVisible();
	} else {
		await expect(c.page.getByText('Post a build from Friday to enter.')).toBeVisible();
	}

	for (const m of [a, b, c]) await m.context.close();
});
