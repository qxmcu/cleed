import { expect, test } from '@playwright/test';

// System pages (spec: System pages and global states): shell + illustration + one sentence + a way forward.

test('unknown URL: 404 inside the shell', async ({ page }) => {
	const res = await page.goto('/this/does/not/exist');
	expect(res?.status()).toBe(404);
	await expect(page.getByText('This page wandered off.')).toBeVisible();
	await expect(page.getByRole('main').getByRole('link', { name: 'Home' })).toBeVisible();
	await expect(page.getByRole('main').getByRole('link', { name: 'Search' })).toBeVisible();
	await expect(page.getByRole('link', { name: 'Skip to content' })).toBeAttached();
	await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
});

const cases = [
	{ path: '/dev/error/401', status: 401, text: 'Sign in to see this.', action: 'Sign in' },
	{ path: '/dev/error/403', status: 403, text: 'You don’t have access to this.', action: 'Back' },
	{
		path: '/dev/error/daily_limit',
		status: 503,
		text: 'posting resumes at 05:30 IST',
		action: 'Keep reading'
	},
	{ path: '/dev/error/maintenance', status: 503, text: 'planned work until', action: 'Status page' }
];
for (const c of cases) {
	test(`${c.path} renders its system page`, async ({ page }) => {
		const res = await page.goto(c.path);
		expect(res?.status()).toBe(c.status);
		await expect(page.getByRole('main').getByText(c.text)).toBeVisible();
		await expect(
			page.getByRole('main').getByRole(c.action === 'Back' ? 'button' : 'link', { name: c.action })
		).toBeVisible();
	});
}

test('401 sign-in link returns to the page', async ({ page }) => {
	await page.goto('/dev/error/401');
	await expect(page.getByRole('main').getByRole('link', { name: 'Sign in' })).toHaveAttribute(
		'href',
		'/signin?next=%2Fdev%2Ferror%2F401'
	);
});

test('500 shows an error ID and never the thrown message', async ({ page }) => {
	const res = await page.goto('/dev/error/crash');
	expect(res?.status()).toBe(500);
	await expect(page.getByText('Something broke on our side. It’s been logged.')).toBeVisible();
	await expect(page.getByText(/Error ID:/)).toBeVisible();
	await expect(page.getByText('dev crash')).toHaveCount(0);
	expect(await page.content()).not.toContain('dev crash');
});

test('429 counts down and keeps Try again disabled meanwhile', async ({ page }) => {
	const res = await page.goto('/dev/error/429');
	expect(res?.status()).toBe(429);
	await expect(page.getByText('Try again in 30 seconds')).toBeVisible();
	await expect(page.getByRole('timer')).toBeVisible();
	await expect(page.getByRole('main').getByRole('button', { name: 'Try again' })).toBeDisabled();
});

test('offline bar appears and network buttons disable while offline', async ({ page, context }) => {
	await page.goto('/dev/components', { waitUntil: 'networkidle' });
	const btn = page.getByRole('button', { name: 'Post build (needs network)' });
	await expect(btn).toBeEnabled();
	await context.setOffline(true);
	await expect(btn).toBeDisabled();
	await context.setOffline(false);
	await expect(btn).toBeEnabled();
});

test('offline bar shows in the shell', async ({ page, context }) => {
	await page.goto('/', { waitUntil: 'networkidle' });
	await context.setOffline(true);
	await expect(page.getByText("You're offline. Your draft is saved.")).toBeVisible();
	await context.setOffline(false);
	await expect(page.getByText("You're offline. Your draft is saved.")).toBeHidden();
});
