// Key user flow 6 (feedback loop): reviewer opens Feedback → full review → submitted → author
// notified → author marks Helpful → the reviewer's profile shows it → build score recalculated.
import { expect, test, type Browser } from '@playwright/test';
import { freshIdentity, hydrated, onboardAdult, signIn, useIdentity } from './helpers.ts';

const REPO = {
	name: 'kettle',
	description: 'Tea timer',
	size: 300,
	pushed_at: new Date().toISOString(),
	language: 'TypeScript'
};

async function member(browser: Browser, name: string, repos: (typeof REPO)[] = []) {
	const context = await browser.newContext();
	const page = await context.newPage();
	const who = freshIdentity({ name, repos });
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

test('full review → author notified → marked Helpful → shows on the reviewer’s profile', async ({
	browser
}) => {
	const author = await member(browser, 'Flow Six Author', [REPO]);
	const reviewer = await member(browser, 'Flow Six Reviewer');

	await author.page.goto('/new?type=build');
	await hydrated(author.page);
	await author.page.getByLabel('Build name').fill('Kettle');
	await author.page.getByLabel('One-liner').fill('A tea timer that knows your cup');
	await author.page.getByLabel('Description').fill('Pick a tea, get a timer.');
	await author.page.getByRole('button', { name: 'Post build' }).click();
	// A new build's page asks about the leaderboard (Discover builds); this flow says Not now.
	await author.page
		.getByRole('dialog', { name: 'Post this on the leaderboard?' })
		.getByRole('button', { name: 'Not now' })
		.click();
	await expect(author.page).toHaveURL(/\/b\/[0-9A-Z]{26}\/kettle$/);
	const buildUrl = author.page.url();
	// The author can't review their own build and sees the owner bar.
	await expect(author.page.getByText("You can't review your own build.")).toBeVisible();
	await expect(author.page.getByRole('region', { name: 'Your build' })).toBeVisible();

	// Reviewer: Give feedback → Full review.
	const r = reviewer.page;
	await r.goto(buildUrl);
	await hydrated(r);
	await r.getByRole('button', { name: 'Give feedback' }).click();
	const dialog = r.getByRole('dialog');
	await dialog.getByRole('button', { name: 'Full review' }).click();
	for (const [legend, n] of [
		['Idea', '5'],
		['Design', '4'],
		['Execution', '4'],
		['Usefulness', '5']
	] as const) {
		await dialog.getByRole('group', { name: legend }).getByRole('radio', { name: n }).check();
	}
	await dialog.getByRole('radio', { name: 'Yes' }).check();
	await dialog
		.getByLabel('What works')
		.fill('Picking the tea first is fast and the timer is easy to read.');
	await dialog
		.getByLabel("What I'd change")
		.fill('Add a sound choice; the default chime is quiet on phones.');
	await dialog.getByRole('button', { name: 'Give feedback' }).click();
	await expect(dialog.getByText('Thanks! The builder will see it now.')).toBeVisible();

	// Author: the bell has the feedback; the panel shows it; Mark helpful.
	await author.page.goto('/notifications');
	await expect(author.page.getByText(/feedback/i).first()).toBeVisible();
	await author.page.goto(buildUrl);
	await hydrated(author.page);
	await expect(author.page.getByText('1 review')).toBeVisible();
	await expect(author.page.getByText('Would use it: 100% yes')).toBeVisible();
	await author.page.getByRole('button', { name: 'Mark helpful' }).click();
	await expect(author.page.getByRole('button', { name: 'Helpful', exact: true })).toBeVisible();

	// Reviewer's profile: Feedback record and the Feedback tab.
	await r.goto(`/@${reviewer.who.handle}`);
	await expect(r.getByText('Gave 1, 1 helpful')).toBeVisible();
	await r.goto(`/@${reviewer.who.handle}?tab=feedback`);
	await expect(r.getByRole('link', { name: 'Kettle' })).toBeVisible();

	// All feedback page.
	await r.goto(buildUrl.replace(/\/kettle$/, '/feedback'));
	await expect(r.getByRole('heading', { name: 'All feedback' })).toBeVisible();
	await expect(r.getByText('Picking the tea first')).toBeVisible();

	await author.context.close();
	await reviewer.context.close();
});
