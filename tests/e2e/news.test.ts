// News at 360, 768 and 1440 px: Latest for signed-out visitors, topic chips, the Tier A reader
// with licence credit, the Tier B brief page, and Discuss → a Discussion listed on the item.
import { expect, test } from '@playwright/test';
import { ulid } from '../../src/lib/shared/ulid.ts';
import { d1, people, signInAs } from './seeded.ts';

test('read news, open both tiers, and discuss an item', async ({ browser, baseURL }, info) => {
	test.setTimeout(90_000);
	const origin = new URL(baseURL!).origin;
	const tag = ulid().slice(-6).toLowerCase();
	const now = Date.now();
	const a = ulid(now - 60_000);
	const b = ulid(now - 120_000);
	d1(
		`INSERT INTO news_items (id, source_id, url, url_hash, title, slug, excerpt, ai_brief, body, topics, published_at)
		 VALUES ('${a}', 'cisa', 'https://cisa.gov/a-${tag}', 'e2e-a-${tag}', 'Advisory ${tag} for routers', 'advisory-${tag}',
		         'Patch now.', NULL, 'First paragraph of the advisory.\n\nSecond paragraph.', '["security"]', ${now - 60_000}),
		        ('${b}', 'github-blog', 'https://github.blog/b-${tag}', 'e2e-b-${tag}', 'Release ${tag} of the CLI', 'release-${tag}',
		         'The feed excerpt.', 'A short AI brief.', NULL, '["open_source"]', ${now - 120_000})`
	);

	const visitor = await browser.newContext();
	const page = await visitor.newPage();
	await page.goto('/news');
	await expect(page.getByRole('heading', { name: 'News', level: 1 })).toBeVisible();
	await expect(page.getByRole('link', { name: 'For you' })).toHaveCount(0);
	await expect(page.getByRole('link', { name: `Advisory ${tag} for routers` })).toBeVisible();
	await page.getByRole('link', { name: 'Security', exact: true }).click();
	await expect(page).toHaveURL(/topic=security/);
	await expect(page.getByRole('link', { name: `Advisory ${tag} for routers` })).toBeVisible();
	await expect(page.getByRole('link', { name: `Release ${tag} of the CLI` })).toHaveCount(0);

	await page.getByRole('link', { name: `Advisory ${tag} for routers` }).click();
	await expect(page).toHaveURL(new RegExp(`/news/${a}/advisory-${tag}$`));
	await expect(
		page.getByText('Cybersecurity and Infrastructure Security Agency (CISA)')
	).toBeVisible();
	await expect(page.getByText('Second paragraph.')).toBeVisible();

	await page.goto(`/news/${b}/wrong-slug`);
	await expect(page).toHaveURL(new RegExp(`/news/${b}/release-${tag}$`));
	await expect(page.getByText('AI summary — can be wrong')).toBeVisible();
	await expect(page.getByRole('link', { name: /Read at source/ })).toHaveAttribute(
		'href',
		`https://github.blog/b-${tag}`
	);
	expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
		true
	);
	await visitor.close();

	const [member] = await people(['news']);
	const ctx = await browser.newContext();
	await signInAs(ctx, origin, member!);
	const p = await ctx.newPage();
	await p.goto(`/news/${b}/release-${tag}`);
	await p.getByRole('link', { name: 'Discuss' }).click();
	await expect(p).toHaveURL(new RegExp(`/new\\?type=discussion&news=${b}`));
	await p.locator('html[data-hydrated]').waitFor({ state: 'attached' });
	await expect(p.getByLabel('Attached news')).toContainText(`Release ${tag} of the CLI`);
	await p.getByLabel('Title').fill(`Thoughts on ${tag} (${info.project.name})`);
	await p.getByLabel('Body').fill('Has anyone tried the new release yet?');
	await p.getByRole('button', { name: 'Post', exact: true }).last().click();
	await expect(p).toHaveURL(/\/p\/[0-9A-Z]{26}\//);
	await expect(p.getByRole('link', { name: new RegExp(`News · GitHub Blog`) })).toBeVisible();
	await p.goto(`/news/${b}/release-${tag}`);
	await expect(
		p.getByRole('link', { name: new RegExp(`Thoughts on ${tag}`) }).first()
	).toBeVisible();
	await ctx.close();
});
