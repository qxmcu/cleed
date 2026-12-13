// Landing page (signed out): centred in the shell at every width, the feature story and the
// safety section render, scroll reveals content, and reduced motion shows everything at once.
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
	// The hero spans most of the viewport and is centred (the bug put it in a 240 px column).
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

test('feature story and safety section render and reveal on scroll', async ({ page }) => {
	await page.goto('/');
	await hydrated(page);
	await expect(
		page.getByRole('heading', { name: 'Made for people who build things.' })
	).toBeAttached();
	for (const name of [
		'A portfolio that shows what you shipped.',
		'Feedback that actually helps.',
		'Communities for what you build.',
		'A launch pad for every build.',
		'Group chats for your crew.',
		'Private messages, safe by default.',
		'Pass it on, or add your take.',
		'Tech news, tuned to your interests.'
	]) {
		const h = page.getByRole('heading', { name, level: 3 });
		await h.scrollIntoViewIfNeeded();
		await expect(h).toBeVisible();
	}
	const safety = page.getByRole('heading', { name: 'Moderation you can see' });
	await safety.scrollIntoViewIfNeeded();
	await expect(page.getByRole('heading', { name: 'People decide' })).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Teen accounts' })).toBeVisible();
	await expect(page.getByRole('heading', { name: 'AI slop marks' })).toBeVisible();
	const card = page.locator('.safety-grid li').first();
	await expect(card).toHaveClass(/\bin\b/);
	await expect(card).toHaveCSS('opacity', '1');
	await expect(page.getByRole('link', { name: 'See the modlog' })).toHaveAttribute(
		'href',
		'/modlog'
	);
	// The decorative marquee and scenes stay out of the accessibility tree.
	await expect(page.locator('.marquee')).toHaveAttribute('aria-hidden', 'true');
});

test('reduced motion: content below the fold is visible without scrolling', async ({ browser }) => {
	const context = await browser.newContext({ reducedMotion: 'reduce' });
	const page = await context.newPage();
	await page.goto('/');
	await hydrated(page);
	await expect(page.locator('.promises li').first()).toHaveCSS('opacity', '1');
	await context.close();
});
