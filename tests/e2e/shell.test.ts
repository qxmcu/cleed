import { expect, test } from '@playwright/test';
import { people, signInAs } from './seeded.ts';

// The shell per breakpoint (spec: Layout and navigation). Uses the dev-only /dev/shell page for
// the signed-in variant; real pages render the signed-out variant until sessions exist.

test('signed-out shell: sign in, search and footer', async ({ page, viewport }) => {
	await page.goto('/');
	const w = viewport!.width;
	await expect(page.getByRole('link', { name: 'Sign in' }).first()).toBeVisible();
	await expect(page.getByRole('contentinfo').getByRole('link', { name: 'Promises' })).toBeVisible();
	if (w < 768) {
		await expect(page.getByRole('link', { name: 'Search' })).toBeVisible();
		await expect(page.getByRole('searchbox')).toBeHidden();
	} else {
		await expect(page.getByRole('searchbox', { name: 'Search Cleed' })).toBeVisible();
	}
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth
	);
	expect(overflow).toBeLessThanOrEqual(0);
});

test('signed-in shell matches the breakpoint layout', async ({ page, viewport }) => {
	await page.goto('/dev/shell', { waitUntil: 'networkidle' });
	const w = viewport!.width;
	const bottom = page.locator('nav.bottombar');
	const left = page.locator('nav.leftnav');
	const rail = page.getByRole('complementary', { name: 'More from Cleed' });

	if (w < 768) {
		await expect(bottom).toBeVisible();
		await expect(left).toBeHidden();
		await expect(rail).toBeHidden();
		await expect(bottom.getByRole('link', { name: 'Notifications unread' })).toBeVisible();
	} else if (w < 1200) {
		await expect(bottom).toBeHidden();
		await expect(left).toBeVisible();
		await expect(left.getByText('News', { exact: true })).toBeHidden();
		await left.getByRole('button', { name: 'Expand menu' }).click();
		await expect(left.getByText('News', { exact: true })).toBeVisible();
		// On tablets the rail sits below the feed, not beside it.
		await expect(rail).toBeVisible();
		const [feed, aside] = await Promise.all([
			page.locator('main').boundingBox(),
			rail.boundingBox()
		]);
		expect(aside!.y).toBeGreaterThanOrEqual(feed!.y + feed!.height - 1);
	} else {
		await expect(left.getByText('News', { exact: true })).toBeVisible();
		await expect(left.getByText('Kerala Builders')).toBeVisible();
		await expect(rail).toBeVisible();
		// From 768 px the bell opens a dropdown, so it is a button.
		await expect(page.getByRole('button', { name: /^Notifications, \d+ unread$/ })).toBeVisible();
	}
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth
	);
	expect(overflow).toBeLessThanOrEqual(0);
});

test('skip link jumps to the main content', async ({ page }) => {
	await page.goto('/');
	await page.keyboard.press('Tab');
	const skip = page.getByRole('link', { name: 'Skip to content' });
	await expect(skip).toBeFocused();
	await skip.press('Enter');
	await expect(page).toHaveURL(/#main$/);
});

test('"/" focuses search on wide screens', async ({ page, viewport }) => {
	test.skip(viewport!.width < 768, 'phones open search as its own page');
	await page.goto('/');
	await page.locator('main').click();
	await page.keyboard.press('/');
	await expect(page.getByRole('searchbox', { name: 'Search Cleed' })).toBeFocused();
});

test('phone bottom bar hides on scroll down and returns on scroll up', async ({
	page,
	viewport
}) => {
	test.skip(viewport!.width >= 768, 'phones only');
	await page.goto('/dev/shell', { waitUntil: 'networkidle' });
	const bar = page.locator('nav.bottombar');
	await page.mouse.wheel(0, 600);
	await expect(bar).toHaveClass(/tucked/);
	await page.mouse.wheel(0, -300);
	await expect(bar).not.toHaveClass(/tucked/);
});

test('account menu lists the spec items for an admin', async ({ page, viewport }) => {
	await page.goto('/dev/shell', { waitUntil: 'networkidle' });
	await page.getByRole('button', { name: 'Account menu' }).click();
	const items = page.getByRole('menuitem');
	await expect(items).toHaveText([
		'Profile',
		'Bookmarks',
		'Settings',
		'Theme',
		'Support Cleed',
		'Keyboard shortcuts',
		'Help and legal',
		'Admin',
		'Mod queues',
		'Sign out'
	]);
	expect(viewport).toBeTruthy();
});

test('feed card titles sit at heading level 2 under the page h1', async ({ page }) => {
	await page.goto('/dev/shell', { waitUntil: 'networkidle' });
	await expect(page.getByRole('heading', { level: 1, name: 'Home' })).toBeAttached();
	await expect(
		page.getByRole('heading', { level: 2, name: 'Monsoon Alerts CLI' }).first()
	).toBeVisible();
});

test('taps show no blue highlight box; the bottom bar uses the tonal pressed fill', async ({
	page,
	viewport
}) => {
	test.skip(viewport!.width >= 768, 'the bottom bar is phone-only');
	await page.goto('/dev/shell', { waitUntil: 'networkidle' });
	const tap = await page.evaluate(() =>
		getComputedStyle(document.documentElement).getPropertyValue('-webkit-tap-highlight-color')
	);
	expect(tap.replace(/\s/g, '')).toBe('rgba(0,0,0,0)');
	const tab = page.locator('nav.bottombar a').first();
	const box = (await tab.boundingBox())!;
	await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
	await page.mouse.down();
	const pressed = await tab.evaluate((el) => getComputedStyle(el).backgroundColor);
	const token = await page.evaluate(() => {
		const probe = document.createElement('div');
		probe.style.background = 'var(--pressed)';
		document.body.appendChild(probe);
		const c = getComputedStyle(probe).backgroundColor;
		probe.remove();
		return c;
	});
	await page.mouse.up();
	expect(pressed).toBe(token);
});

test('signed-in home links to Ship Friday and Discover builds on phones', async ({
	context,
	page,
	viewport,
	baseURL
}) => {
	const [me] = await people(['phl']);
	await signInAs(context, baseURL!, me!);
	await page.goto('/');
	const links = page.getByRole('navigation', { name: 'Explore builds' });
	if (viewport!.width < 768) {
		await expect(links.getByRole('link', { name: 'Ship Friday' })).toBeVisible();
		await expect(links.getByRole('link', { name: 'Discover builds' })).toBeVisible();
		await links.getByRole('link', { name: 'Discover builds' }).click();
		await expect(page).toHaveURL(/\/discover/);
	} else {
		// From 768 px the left nav already carries both links.
		await expect(links).toBeHidden();
	}
});

test('support page: UPI QR for the maintainer and free ways to help', async ({
	page,
	viewport
}) => {
	await page.goto('/support');
	await expect(page.getByRole('heading', { name: 'Support Cleed', level: 1 })).toBeVisible();
	await expect(
		page.getByRole('heading', { name: 'UPI payment, directly to the maintainer' })
	).toBeVisible();
	await expect(page.getByRole('img', { name: /QR code for UPI payment/ })).toBeVisible();
	await expect(page.getByText('jkoshy564@oksbi')).toBeVisible();
	const pay = page.getByRole('link', { name: 'Pay with a UPI app' });
	if (viewport!.width < 768) {
		await expect(pay).toBeVisible();
		await expect(pay).toHaveAttribute('href', /^upi:\/\/pay\?pa=jkoshy564@oksbi/);
	} else await expect(pay).toBeHidden();
	await expect(page.getByRole('link', { name: 'Star the repo on GitHub' })).toHaveAttribute(
		'href',
		'https://github.com/qxmcu/cleed'
	);
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth
	);
	expect(overflow).toBeLessThanOrEqual(0);
});
