import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

// Launch hardening: public pages pass axe (WCAG 2.1 A/AA) in both themes, and the SEO files exist.
const ROUTES = [
	'/',
	'/about',
	'/promises',
	'/status',
	'/changelog',
	'/news',
	'/c',
	'/legal/privacy'
];

for (const theme of ['dark', 'paper'] as const) {
	for (const route of ROUTES) {
		test(`${route} has no axe violations in ${theme}`, async ({ page, context, baseURL }) => {
			await context.addCookies([{ name: 'cleed_theme', value: theme, url: baseURL! }]);
			// Reduced motion shows scroll-reveal content at full opacity, so contrast is measured on
			// the settled page rather than mid-fade.
			await page.emulateMedia({ reducedMotion: 'reduce' });
			const res = await page.goto(route, { waitUntil: 'networkidle' });
			expect(res?.status()).toBe(200);
			const { violations } = await new AxeBuilder({ page })
				.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
				.analyze();
			expect(
				violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)
			).toEqual([]);
		});
	}
}

test('robots.txt points at the sitemap and keeps private areas out', async ({ request }) => {
	const res = await request.get('/robots.txt');
	const body = await res.text();
	expect(body).toContain('Sitemap: https://cleed.fyi/sitemap.xml');
	for (const path of ['/admin', '/api/', '/settings', '/messages']) {
		expect(body).toContain(`Disallow: ${path}`);
	}
});

test('sitemap.xml is valid XML with absolute URLs on one origin', async ({ request }) => {
	const res = await request.get('/sitemap.xml');
	expect(res.status()).toBe(200);
	expect(res.headers()['content-type']).toContain('xml');
	const body = await res.text();
	expect(body).toMatch(/^<\?xml/);
	expect(body).toContain('<urlset');
	const locs = [...body.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1] ?? '');
	expect(locs.length).toBeGreaterThan(0);
	// Every URL is absolute and on the configured public origin (cleed.fyi in production).
	const origin = new URL(locs[0]!).origin;
	for (const loc of locs) expect(new URL(loc).origin).toBe(origin);
	expect(locs.some((l) => l.includes('/settings') || l.includes('/admin'))).toBe(false);
});

test('pages carry a canonical URL and Open Graph tags', async ({ page }) => {
	await page.goto('/status');
	await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
		'href',
		/^https?:\/\/[^/]+\/status$/
	);
	await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', /icon-512/);
	await expect(page.locator('meta[property="og:site_name"]')).toHaveAttribute('content', 'cleed.');
});

test('status and changelog pages render', async ({ page }) => {
	await page.goto('/status');
	await expect(page.getByRole('heading', { level: 1, name: 'Status' })).toBeVisible();
	await expect(page.getByText('Notifications')).toBeVisible();
	await page.goto('/changelog');
	await expect(page.getByRole('heading', { level: 1, name: 'Changelog' })).toBeVisible();
	await expect(page.getByText('cleed.fyi').first()).toBeVisible();
});
