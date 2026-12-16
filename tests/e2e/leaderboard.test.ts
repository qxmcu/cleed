// Discover builds as the product leaderboard at 360, 768 and 1440 px (build-spec › Discover
// builds): a new build's page asks whether to list it; the AI check marks fields to fix before
// it goes up; the listing shows its AI estimate; an earned top-4 badge comes with README snippets.
import { expect, test, type Page } from '@playwright/test';
import { d1, people, signInAs } from './seeded.ts';
import { ulid } from '../../src/lib/shared/ulid.ts';

test.use({ actionTimeout: 15_000 });

const ready = (p: Page) => p.locator('html[data-hydrated]').waitFor({ state: 'attached' });
const noOverflow = (p: Page) =>
	p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test('list a new build from its page, fix what the AI marks, and get a badge', async ({
	browser,
	baseURL
}, info) => {
	test.setTimeout(120_000);
	const origin = new URL(baseURL!).origin;
	const [maker] = await people(['lbm']);
	const postId = ulid();
	const now = Date.now();
	const name = 'Lamp ' + postId.slice(-5);
	d1(
		`INSERT INTO posts (id, author_id, type, title, body, body_masked, body_html, body_html_masked, flair, last_activity_at, created_at, slug)
		 VALUES ('${postId}','${maker!.id}','build','${name}','A desk lamp','A desk lamp','<p>A desk lamp</p>','<p>A desk lamp</p>','show_and_tell',${now},${now},'lamp');
		 INSERT INTO builds (post_id, name, one_liner, links) VALUES ('${postId}','${name}','A desk lamp','{}')`
	);
	const ctx = await browser.newContext({ baseURL: origin, viewport: info.project.use.viewport });
	try {
		await signInAs(ctx, origin, maker!);
		const a = await ctx.newPage();
		// The editor lands here after publishing a build.
		await a.goto(`/b/${postId}/lamp?published=1`);
		await ready(a);
		const ask = a.getByRole('dialog', { name: 'Post this on the leaderboard?' });
		await expect(ask).toBeVisible();
		await expect(a).toHaveURL(new RegExp(`/b/${postId}/lamp$`));
		expect(await noOverflow(a)).toBe(true);
		await ask.getByRole('button', { name: 'List it' }).click();
		await expect(a).toHaveURL(new RegExp(`/discover/new\\?build=${postId}$`));
		await ready(a);

		await a.getByLabel(/Tagline/).fill('asdf');
		await a.getByLabel(/Description/).fill('lorem ipsum');
		await a.getByRole('button', { name: 'List build' }).click();
		await expect(a.getByText('The tagline looks like placeholder text.')).toBeVisible();
		await expect(a.getByText('The description looks like placeholder text.')).toBeVisible();
		await expect(a.getByLabel(/Tagline/)).toBeFocused();
		expect(await noOverflow(a)).toBe(true);

		await a.getByLabel(/Tagline/).fill('Warm light that follows the sun');
		await a.getByLabel(/Description/).fill('A lamp that dims with daylight. Open hardware.');
		await a.getByRole('button', { name: 'List build' }).click();
		await expect(a).toHaveURL(/\/discover\?period=new$/);
		await expect(a.getByText(/Your build is listed\. AI estimate: \d+\/10\./)).toBeVisible();
		const row = a.getByRole('listitem').filter({ has: a.getByRole('link', { name, exact: true }) });
		await expect(row.getByText(/AI estimate \d+\/10/)).toBeVisible();

		// Revisiting the build page doesn't ask again once it's listed.
		await a.goto(`/b/${postId}/lamp?published=1`);
		await ready(a);
		await expect(a.getByRole('dialog', { name: 'Post this on the leaderboard?' })).toHaveCount(0);

		// A badge earned by the hourly job shows with its snippets, and the image is served.
		await a.goto(`/discover/new?build=${postId}`);
		await ready(a);
		await expect(a.getByText(/Hold a top 4 spot/)).toBeVisible();
		d1(
			`INSERT INTO discover_badges (post_id, board, earned_at) VALUES ('${postId}','all',${Date.now()})`
		);
		await a.reload();
		await ready(a);
		await expect(a.getByRole('heading', { name: 'README badges' })).toBeVisible();
		await expect(a.getByLabel('Markdown, All time')).toHaveValue(
			new RegExp(`/badge/top/${postId}/all\\.svg`)
		);
		expect(await noOverflow(a)).toBe(true);
		const svg = await a.request.get(`/badge/top/${postId}/all.svg`);
		expect(svg.status()).toBe(200);
		expect(svg.headers()['content-type']).toBe('image/svg+xml; charset=utf-8');
		expect(svg.headers()['set-cookie']).toBeUndefined();
		expect(await svg.text()).toContain('Top 4 · all time');
	} finally {
		await ctx.close();
	}
});
