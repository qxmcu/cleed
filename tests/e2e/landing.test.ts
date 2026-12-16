// Landing page (signed out): a plain introduction with one Join button, then the Features,
// Reviews and Moderation rows; real data only (Built on Cleed appears only with 3 real items,
// Ship Friday stays hidden behind its flag); no horizontal overflow at any width.
// The thresholds themselves are tested against the database in tests/api/landing.test.ts.
import { expect, test } from '@playwright/test';

const hydrated = (page: import('@playwright/test').Page) =>
	expect(page.locator('html')).toHaveAttribute('data-hydrated', '');

const overflow = (page: import('@playwright/test').Page) =>
	page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('introduces Cleed in plain words with one Join button', async ({ page }) => {
	await page.goto('/');
	await hydrated(page);
	const main = page.locator('main');
	await expect(main.getByRole('heading', { level: 1 })).toHaveText(
		'Cleed is a place to share what you’re building and get feedback on it.'
	);
	const join = main.getByRole('link', { name: 'Join Cleed' });
	await expect(join).toHaveCount(1);
	await expect(join).toHaveAttribute('href', '/signin');
	await expect(main.getByText('Sign in with GitHub, Google, Discord or GitLab.')).toBeVisible();
	expect(await overflow(page)).toBe(0);
});

test('rows come in order: Features, Reviews, Moderation', async ({ page }) => {
	await page.goto('/');
	await hydrated(page);
	const main = page.locator('main');
	const order = await main
		.getByRole('heading', { level: 2 })
		.evaluateAll((hs) => hs.map((h) => h.textContent?.trim()));
	expect(order).toEqual([
		'Features',
		'Reviews',
		'Moderation',
		...(order.includes('Built on Cleed') ? ['Built on Cleed'] : [])
	]);
	await expect(
		main.getByRole('img', {
			name: 'The review form: four ratings from 1 to 5 and a Yes, Maybe or No answer'
		})
	).toBeVisible();
	await expect(main.getByRole('link', { name: 'Read the moderation log' })).toHaveAttribute(
		'href',
		'/modlog'
	);
	await expect(main.getByRole('heading', { name: 'Ship Friday' })).toHaveCount(0);
});

test('shows only real data, and says nothing about open source or donations', async ({ page }) => {
	await page.goto('/');
	await hydrated(page);
	const main = page.locator('main');
	const text = (await main.innerText()).toLowerCase();
	for (const word of [
		'example',
		'untitled',
		'open source',
		'open-source',
		'donate',
		'support cleed'
	])
		expect(text).not.toContain(word);

	// Built on Cleed: hidden, or exactly 3 titled posts.
	const built = main.locator('.built');
	if (await built.count()) {
		const titles = built.locator('.title');
		await expect(titles).toHaveCount(3);
		for (const t of await titles.allInnerTexts()) expect(t.trim().length).toBeGreaterThan(0);
	} else {
		await expect(main.getByRole('heading', { name: 'Built on Cleed' })).toHaveCount(0);
	}
});

test('the footer carries the legal links', async ({ page }) => {
	await page.goto('/');
	const footer = page.getByRole('contentinfo');
	const links: [string, string][] = [
		['Terms of Service', '/legal/terms'],
		['Privacy Notice', '/legal/privacy'],
		['Community Guidelines', '/legal/guidelines'],
		['Cookie Notice', '/legal/cookies']
	];
	for (const [name, href] of links)
		await expect(footer.getByRole('link', { name, exact: true })).toHaveAttribute('href', href);
	// The Grievance Officer page stays live (legal pages link to it) but is off the footer.
	await expect(footer.getByRole('link', { name: 'Grievance Officer' })).toHaveCount(0);
	await expect(footer.getByText('Essential cookies only')).toBeVisible();
});

test('signed-out pages use the full centre column on wide screens', async ({ page }) => {
	await page.goto('/about');
	const vw = page.viewportSize()!.width;
	const main = await page.locator('main').boundingBox();
	expect(main).not.toBeNull();
	expect(main!.width).toBeGreaterThan(Math.min(vw - 64, 900));
});

test('/features lists every feature once, in five groups', async ({ page }) => {
	await page.goto('/features');
	await hydrated(page);
	const main = page.locator('main');
	await expect(main.getByRole('heading', { level: 1 })).toHaveText('Features');
	await expect(main.getByRole('heading', { level: 2 })).toHaveCount(5);
	const titles = await main.locator('dt').allInnerTexts();
	const lines = await main.locator('dd').allInnerTexts();
	expect(titles.length).toBeGreaterThan(30);
	expect(new Set(titles).size).toBe(titles.length);
	expect(new Set(lines).size).toBe(lines.length);
	await expect(main.getByRole('link', { name: 'Join Cleed' })).toHaveAttribute('href', '/signin');
	expect(await overflow(page)).toBe(0);
});
