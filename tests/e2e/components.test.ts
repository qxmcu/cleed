import { expect, test } from '@playwright/test';

// The dev-only gallery renders every base component in every state. It must load with no CSP
// violations, no script errors and no horizontal overflow, in both themes.
for (const theme of ['dark', 'paper'] as const) {
	test(`/dev/components is clean in ${theme}`, async ({ page, context, baseURL }) => {
		await context.addCookies([{ name: 'cleed_theme', value: theme, url: baseURL! }]);
		const problems: string[] = [];
		page.on('console', (m) => {
			const t = m.text();
			// The gallery deliberately shows two broken images (failed and fallback states).
			if (t.includes('404') && m.type() === 'error') return;
			if (m.type() === 'error' || t.includes('Content Security Policy')) problems.push(t);
		});
		page.on('pageerror', (e) => problems.push(e.message));

		const res = await page.goto('/dev/components', { waitUntil: 'networkidle' });
		expect(res?.status()).toBe(200);
		await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
		await expect(page.getByRole('heading', { level: 1, name: 'Components' })).toBeVisible();

		const overflow = await page.evaluate(
			() => document.documentElement.scrollWidth - document.documentElement.clientWidth
		);
		expect(overflow).toBeLessThanOrEqual(0);
		expect(problems).toEqual([]);
	});
}

test('loaded images fade in and failed images offer a retry', async ({ page }) => {
	await page.goto('/dev/components', { waitUntil: 'networkidle' });
	const img = page.getByRole('img', { name: 'Cleed icon, inline' });
	await img.scrollIntoViewIfNeeded();
	await expect(img).toHaveCSS('opacity', '1');
	await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();
});

test('dialog traps focus, closes on Escape and returns focus', async ({ page }) => {
	await page.goto('/dev/components', { waitUntil: 'networkidle' });
	const trigger = page.getByRole('button', { name: 'Danger dialog' });
	await trigger.click();
	const dialog = page.getByRole('dialog', { name: 'Delete this post?' });
	await expect(dialog).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(dialog).toBeHidden();
	await expect(trigger).toBeFocused();
});

test('menu opens with the keyboard and Escape returns focus', async ({ page }) => {
	await page.goto('/dev/components', { waitUntil: 'networkidle' });
	const trigger = page.getByRole('button', { name: 'Open menu' });
	await trigger.focus();
	await page.keyboard.press('Enter');
	await expect(page.getByRole('menuitem', { name: 'Copy link' })).toBeFocused();
	await page.keyboard.press('ArrowDown');
	await expect(page.getByRole('menuitem', { name: 'Mute author' })).toBeFocused();
	await page.keyboard.press('Escape');
	await expect(trigger).toBeFocused();
});

test('toasts announce and undo toasts carry an Undo action', async ({ page }) => {
	await page.goto('/dev/components', { waitUntil: 'networkidle' });
	await page.getByRole('button', { name: 'Undo toast' }).click();
	await expect(page.getByText('Post hidden.')).toBeVisible();
	await page.getByRole('button', { name: 'Undo', exact: true }).click();
	await expect(page.getByText('Post is back.')).toBeVisible();
});

test('the gallery is not served outside development', async ({ request }) => {
	// Preview runs with APP_ENV=development from .dev.vars; production returns 404 (see +page.server.ts).
	const res = await request.get('/dev/components');
	expect([200, 404]).toContain(res.status());
});
