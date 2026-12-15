// Add-ons at 360, 768 and 1440 px (docs/last-minute-add-ons.md): starting a group chat and
// joining it from Requests, and listing a build on Discover and upvoting it.
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { d1, people, signInAs, type Person } from './seeded.ts';
import { ulid } from '../../src/lib/shared/ulid.ts';

test.use({ actionTimeout: 15_000 });

const ready = (p: Page) => p.locator('html[data-hydrated]').waitFor({ state: 'attached' });
const noOverflow = (p: Page) =>
	p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

function agreeToDmTerms(list: Person[]) {
	const now = Date.now();
	d1(
		list
			.map(
				(u) =>
					`INSERT INTO consents (id, user_id, type, version, action, method, created_at) VALUES ('${ulid()}','${u.id}','dm_terms','1.0','given','checkbox',${now})`
			)
			.join('; ')
	);
}

async function opener(
	browser: import('@playwright/test').Browser,
	origin: string,
	viewport: { width: number; height: number } | null,
	contexts: BrowserContext[],
	parallel: number
) {
	return async (p: Person) => {
		const context = await browser.newContext({ baseURL: origin, viewport });
		contexts.push(context);
		await context.setExtraHTTPHeaders({
			'cf-connecting-ip': `198.51.101.${contexts.length}${parallel}`
		});
		await signInAs(context, origin, p);
		return context.newPage();
	};
}

test('start a group, invite someone, and they join from Requests', async ({
	browser,
	baseURL
}, info) => {
	test.setTimeout(120_000);
	const origin = new URL(baseURL!).origin;
	const [owner, guest] = await people(['gro', 'grg']);
	agreeToDmTerms([owner!, guest!]);
	const contexts: BrowserContext[] = [];
	const open = await opener(
		browser,
		origin,
		info.project.use.viewport ?? null,
		contexts,
		info.parallelIndex
	);
	try {
		const a = await open(owner!);
		await a.goto('/messages');
		await ready(a);
		await a.getByRole('link', { name: 'New group' }).click();
		await ready(a);
		await a.getByLabel('Group name').fill('Weekend hackers');
		await a.getByLabel('Invite people (handles, comma separated)').fill('@' + guest!.handle);
		await a.getByRole('button', { name: 'Create group' }).click();
		await expect(a).toHaveURL(/\/messages\/[0-9A-Z]{26}$/);
		const groupUrl = a.url();
		await expect(a.getByRole('button', { name: 'Weekend hackers' })).toBeVisible();
		await a.getByLabel('Message', { exact: true }).fill('Welcome, everyone');
		await a.getByRole('button', { name: 'Send', exact: true }).click();
		await expect(
			a.getByRole('list', { name: 'Messages' }).getByText('Welcome, everyone')
		).toBeVisible();
		expect(await noOverflow(a)).toBe(true);

		const b = await open(guest!);
		await b.goto('/messages?folder=requests');
		await ready(b);
		await b
			.getByRole('link', { name: /Weekend hackers/ })
			.first()
			.click();
		await ready(b);
		const invite = b.getByRole('region', { name: 'Group invitation' });
		await invite.getByRole('button', { name: 'Join group' }).click();
		await expect(invite).toHaveCount(0);
		await b.getByLabel('Message', { exact: true }).fill('Thanks for the invite');
		await b.getByRole('button', { name: 'Send', exact: true }).click();
		await expect(
			b.getByRole('list', { name: 'Messages' }).getByText('Thanks for the invite')
		).toBeVisible();

		// The owner sees the new member's message with their name above it.
		await a.goto(groupUrl);
		await ready(a);
		const messages = a.getByRole('list', { name: 'Messages' });
		await expect(messages.getByText('Thanks for the invite')).toBeVisible({ timeout: 15_000 });
		await expect(messages.getByText(guest!.handle, { exact: true }).first()).toBeVisible();
		await a.getByRole('button', { name: 'Weekend hackers' }).click();
		await expect(a.getByRole('dialog').getByRole('link', { name: guest!.handle })).toBeVisible();
	} finally {
		await Promise.all(contexts.map((c) => c.close()));
	}
});

test('list a build on Discover and upvote it', async ({ browser, baseURL }, info) => {
	test.setTimeout(120_000);
	const origin = new URL(baseURL!).origin;
	const [maker, fan] = await people(['dsm', 'dsf']);
	const postId = ulid();
	const now = Date.now();
	const name = 'Robo ' + postId.slice(-5);
	d1(
		`INSERT INTO posts (id, author_id, type, title, body, body_masked, body_html, body_html_masked, flair, last_activity_at, created_at, slug)
		 VALUES ('${postId}','${maker!.id}','build','${name}','A robot arm','A robot arm','<p>A robot arm</p>','<p>A robot arm</p>','show_and_tell',${now},${now},'robo');
		 INSERT INTO builds (post_id, name, one_liner, links) VALUES ('${postId}','${name}','A tiny robot arm','{"repo":"https://github.com/example/robo"}')`
	);
	const contexts: BrowserContext[] = [];
	const open = await opener(
		browser,
		origin,
		info.project.use.viewport ?? null,
		contexts,
		info.parallelIndex
	);
	try {
		const signedOut = await browser.newContext({
			baseURL: origin,
			viewport: info.project.use.viewport
		});
		contexts.push(signedOut);
		const s = await signedOut.newPage();
		await s.goto('/discover');
		await ready(s);
		await expect(s.getByRole('heading', { name: 'Discover builds' })).toBeVisible();
		await expect(s.getByRole('link', { name: 'Sign in to list a build' })).toBeVisible();
		expect(await noOverflow(s)).toBe(true);

		const a = await open(maker!);
		await a.goto(`/discover/new?build=${postId}`);
		await ready(a);
		await a.getByLabel(/Tagline/).fill('Arms for every desk');
		await a.getByLabel(/Description/).fill('Built in a weekend from spare servos.');
		await expect(a.getByLabel('Repo link')).toHaveValue('https://github.com/example/robo');
		await a.getByRole('button', { name: 'List build' }).click();
		await expect(a).toHaveURL(/\/discover\?period=new$/);
		await expect(a.getByRole('link', { name, exact: true })).toBeVisible();
		expect(await noOverflow(a)).toBe(true);

		const b = await open(fan!);
		await b.goto('/discover?period=new');
		await ready(b);
		const vote = b.getByRole('button', { name: new RegExp(`^Upvote ${name}`) });
		// The count updates optimistically; wait for the server to store the vote before reloading.
		const saved = b.waitForResponse(
			(r) => r.url().includes('/upvote') && r.request().method() === 'PUT' && r.ok()
		);
		await vote.click();
		await saved;
		await expect(vote).toHaveAttribute('aria-pressed', 'true');
		await expect(vote).toContainText('1');
		await b.reload();
		await ready(b);
		await expect(
			b.getByRole('button', { name: new RegExp(`^Upvote ${name}, 1 upvotes`) })
		).toBeVisible();
	} finally {
		await Promise.all(contexts.map((c) => c.close()));
	}
});

test('a teen’s Trusted colleague invite shows a QR code next to Copy and Share', async ({
	browser,
	baseURL
}, info) => {
	const [teen] = await people(['qrteen'], { ages: { qrteen: '14-17' } });
	agreeToDmTerms([teen!]);
	const contexts: BrowserContext[] = [];
	const open = await opener(browser, baseURL!, info.project.use.viewport ?? null, contexts, 7);
	try {
		const page = await open(teen!);
		await page.goto('/settings/messages');
		await ready(page);
		await page.getByRole('button', { name: 'Create an invite link' }).click();
		const qr = page.getByRole('img', { name: 'QR code for the invite link' });
		await expect(qr).toBeVisible();
		expect(await qr.locator('path').getAttribute('d')).toMatch(/^M\d+ \d+h1v1h-1z/);
		await expect(page.getByRole('button', { name: 'Copy link' })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Share' })).toBeVisible();
		expect(await noOverflow(page)).toBe(true);
	} finally {
		await Promise.all(contexts.map((c) => c.close()));
	}
});
