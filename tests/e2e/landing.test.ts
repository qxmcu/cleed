// Landing page (signed out): centred at every width, the eight sections in order, real data
// only (no example content; Ship Friday's leaderboard and Built on Cleed appear only with 3 or
// more real items), about five screens tall on desktop, and reduced motion shows everything.
// The thresholds themselves are tested against the database in tests/api/landing.test.ts.
import { expect, test } from '@playwright/test';

const hydrated = (page: import('@playwright/test').Page) =>
	expect(page.locator('html')).toHaveAttribute('data-hydrated', '');

test('landing is centred, not pushed into the nav column, with no horizontal overflow', async ({
	page
}) => {
	await page.goto('/');
	await hydrated(page);
	const vw = page.viewportSize()!.width;
	const hero = await page.locator('.hero').boundingBox();
	expect(hero).not.toBeNull();
	expect(hero!.width).toBeGreaterThan(Math.min(vw - 64, 900));
	const left = hero!.x;
	const right = vw - (hero!.x + hero!.width);
	expect(Math.abs(left - right)).toBeLessThan(24);
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth
	);
	expect(overflow).toBe(0);
});

test('signed-out pages use the full centre column on wide screens', async ({ page }) => {
	await page.goto('/about');
	const vw = page.viewportSize()!.width;
	const main = await page.locator('main').boundingBox();
	expect(main).not.toBeNull();
	expect(main!.width).toBeGreaterThan(Math.min(vw - 64, 900));
});

test('renders the sections in order, with the calls to action', async ({ page }) => {
	await page.goto('/');
	await hydrated(page);
	const main = page.locator('main');
	await expect(main.getByRole('heading', { level: 1 })).toHaveText('Show what you’ve built.');
	await expect(
		main.getByText('Real feedback from builders. No ads, no clout games.')
	).toBeVisible();
	await expect(main.getByRole('link', { name: 'Join free' }).first()).toHaveAttribute(
		'href',
		'/signin'
	);
	await expect(main.getByRole('link', { name: 'See what’s being built' })).toHaveAttribute(
		'href',
		'/discover'
	);
	const order = await main
		.getByRole('heading', { level: 2 })
		.evaluateAll((hs) => hs.map((h) => h.textContent?.trim()));
	const expected = [
		'Your work, on one page.',
		'Feedback that helps.',
		'Ship Friday',
		'Fair by design.',
		...(order.includes('Built on Cleed') ? ['Built on Cleed'] : []),
		'Show what you’ve built.'
	];
	expect(order).toEqual(expected);
	await expect(main.getByText('No ads. No trackers. Open source. Free.')).toBeAttached();
	await expect(main.getByRole('link', { name: 'Read the modlog' })).toHaveAttribute(
		'href',
		'/modlog'
	);
	await expect(main.getByRole('link', { name: 'See all features' })).toHaveAttribute(
		'href',
		'/features'
	);
	await expect(
		page.getByRole('contentinfo').getByRole('link', { name: 'Features' })
	).toHaveAttribute('href', '/features');
	// Sections reveal as they scroll in.
	const fair = main.locator('.fair');
	await fair.scrollIntoViewIfNeeded();
	await expect(fair).toHaveClass(/\bin\b/);
	await expect(fair).toHaveCSS('opacity', '1');
});

test('shows only real data: no examples, and live blocks need 3 real items', async ({
	page,
	request
}) => {
	await page.goto('/');
	await hydrated(page);
	const main = page.locator('main');
	const text = (await main.innerText()).toLowerCase();
	expect(text).not.toContain('example');
	expect(text).not.toContain('post by');
	expect(text).not.toContain('untitled');

	// Ship Friday: a leaderboard of 3 real, linked entries, or the line and its illustration.
	const board = main.getByRole('list', { name: 'This week’s Ship Friday entries' });
	if (await board.count()) {
		const links = board.getByRole('link');
		await expect(links).toHaveCount(3);
		for (const href of await links.evaluateAll((as) => as.map((a) => a.getAttribute('href')))) {
			expect((await request.get(href!)).status()).toBe(200);
		}
	} else {
		await expect(main.getByText('Every Friday, share what you shipped.')).toBeVisible();
		await expect(main.locator('[data-scene="ship-friday"] svg')).toBeAttached();
	}

	// Built on Cleed: hidden, or exactly 3 titled posts that open.
	const built = main.locator('.built');
	if (await built.count()) {
		const titles = built.getByRole('heading', { level: 3 });
		await expect(titles).toHaveCount(3);
		for (const t of await titles.allInnerTexts()) expect(t.trim().length).toBeGreaterThan(0);
	} else {
		await expect(main.getByRole('heading', { name: 'Built on Cleed' })).toHaveCount(0);
	}
});

test('about five screens tall on desktop, and nothing read twice', async ({ page }) => {
	await page.goto('/');
	await hydrated(page);
	const { width, height } = page.viewportSize()!;
	if (width >= 1440) {
		const total = await page.evaluate(() => document.documentElement.scrollHeight);
		expect(total).toBeLessThanOrEqual(height * 5.5);
	}
	// No duplicated lists (the old feature pills were rendered twice for a marquee).
	await expect(page.locator('.marquee')).toHaveCount(0);
	const items = await page
		.locator('main li')
		.evaluateAll((li) => li.map((l) => l.textContent?.replace(/\s+/g, ' ').trim()));
	expect(new Set(items).size).toBe(items.length);
});

test('reduced motion: content below the fold is visible without scrolling', async ({ browser }) => {
	const context = await browser.newContext({ reducedMotion: 'reduce' });
	const page = await context.newPage();
	await page.goto('/');
	await hydrated(page);
	await expect(page.locator('.promises')).toHaveCSS('opacity', '1');
	await expect(page.locator('.end')).toHaveCSS('opacity', '1');
	await context.close();
});

test('/features lists every feature once, in five groups', async ({ page }) => {
	await page.goto('/features');
	await hydrated(page);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Everything in Cleed');
	await expect(page.getByRole('heading', { level: 2 })).toHaveText([
		'Build and share',
		'People and careers',
		'Talk',
		'Stay in the loop',
		'Safety and control'
	]);
	const titles = await page.locator('dt').allInnerTexts();
	const lines = await page.locator('dd').allInnerTexts();
	expect(titles.length).toBeGreaterThan(40);
	expect(new Set(titles).size).toBe(titles.length);
	expect(new Set(lines).size).toBe(lines.length);
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth
	);
	expect(overflow).toBe(0);
});
