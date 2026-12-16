// Key user flow 5: posting a build. Editor › Build → checks (flair, cooldown; alt text only
// while uploads are on) → saved and live → swear masking stored → followers' bells.
import { expect, test, type Browser } from '@playwright/test';
import { freshIdentity, hydrated, onboardAdult, signIn, useIdentity } from './helpers.ts';

const BUILDER_REPO = {
	name: 'rain-cli',
	description: 'Rain alerts',
	size: 300,
	pushed_at: new Date().toISOString(),
	language: 'Rust'
};

async function member(browser: Browser, repos = [BUILDER_REPO]) {
	const context = await browser.newContext();
	const page = await context.newPage();
	const who = freshIdentity({ name: 'Flow Five', repos });
	await useIdentity(context, who);
	await signIn(page);
	await onboardAdult(page, who.handle);
	await page.getByLabel('Say hi').fill(`Hello, I am ${who.handle}.`);
	await page.getByRole('button', { name: 'Post', exact: true }).click();
	await page.getByRole('button', { name: 'I understand' }).click();
	await expect(page).toHaveURL(/\?welcome=1$/);
	await page.getByRole('button', { name: 'Not now' }).click();
	return { context, page, who, firstPostUrl: page.url().replace(/\?.*$/, '') };
}

test('a Builder posts a build: it goes live, swears are masked and followers get a bell', async ({
	browser
}) => {
	const author = await member(browser);
	const follower = await member(browser, []);

	// The follower follows the author from the author's first post.
	await follower.page.goto(author.firstPostUrl);
	await follower.page.getByRole('button', { name: 'Follow', exact: true }).click();
	await expect(follower.page.getByRole('button', { name: 'Following' })).toBeVisible();

	// Editor › Build.
	const { page } = author;
	await page.goto('/new?type=build');
	await hydrated(page);
	await page.getByLabel('Build name').fill('Rain CLI');
	await page.getByLabel('One-liner').fill('Rain warnings in your terminal');
	await page.getByLabel('Repo link').fill('https://github.com/example/rain-cli');
	await page.getByLabel('Description').fill('Works on 2G. No more shit forecasts.');
	await page.getByRole('button', { name: 'Post build' }).click();
	// Check: no links in the first 24 hours of an account.
	await expect(page.getByRole('alert')).toHaveText(
		'New accounts can add links after their first 24 hours.'
	);
	await page.getByLabel('Repo link').fill('');
	await page.getByRole('button', { name: 'Post build' }).click();
	// A new build's page asks about the leaderboard (Discover builds); this flow says Not now.
	await page
		.getByRole('dialog', { name: 'Post this on the leaderboard?' })
		.getByRole('button', { name: 'Not now' })
		.click();

	await expect(page).toHaveURL(/\/b\/[0-9A-Z]{26}\/rain-cli$/);
	await expect(page.getByRole('heading', { level: 1, name: 'Rain CLI' })).toBeVisible();
	await expect(page.getByText('Rain warnings in your terminal')).toBeVisible();
	const buildUrl = page.url();

	// The follower has masking on (the default) and sees the masked word; the bell has the build.
	await follower.page.goto(buildUrl);
	await expect(follower.page.getByText('No more s*** forecasts.')).toBeVisible();
	await follower.page.goto('/notifications');
	await expect(
		follower.page.getByRole('link', { name: /Test Builder posted a new build/ })
	).toBeVisible();

	// Checks: one Show & Tell every 48 hours, with the time until the next one.
	await page.goto('/new?type=build');
	await hydrated(page);
	await page.getByLabel('Build name').fill('Second tool');
	await page.getByLabel('One-liner').fill('Another one');
	await page.getByLabel('Description').fill('Too soon.');
	await page.getByRole('button', { name: 'Post build' }).click();
	await expect(page.getByRole('alert')).toHaveText(/Next Show & Tell in \d+h \d+m/);

	await author.context.close();
	await follower.context.close();
});

test('the editor asks for a flair and keeps a draft across reloads', async ({ browser }) => {
	const { page, context } = await member(browser, []);
	await page.goto('/new');
	await hydrated(page);
	await page.getByLabel('Body').fill('Release trains for student teams: how do you pick a date?');
	await page.getByRole('button', { name: 'Post', exact: true }).last().click(); // not the type tab
	await expect(page.getByRole('alert')).toHaveText('Pick a flair.');

	await expect(page.getByText('Draft saved')).toBeVisible({ timeout: 8000 });
	await page.reload();
	await expect(page.getByText(/You have a draft from/)).toBeVisible();
	await page.getByRole('button', { name: 'Restore' }).click();
	await expect(page.getByLabel('Body')).toHaveValue(
		'Release trains for student teams: how do you pick a date?'
	);
	await page.getByRole('group', { name: 'Flair' }).getByRole('button', { name: 'Ask' }).click();
	await page.getByRole('button', { name: 'Post', exact: true }).last().click();
	await expect(page).toHaveURL(/\/p\/[0-9A-Z]{26}\//);
	await expect(page.getByText('how do you pick a date?')).toBeVisible();
	await context.close();
});
