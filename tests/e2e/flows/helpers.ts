// Shared steps for the key user flows. The stub server (tests/stub/server.ts) plays every OAuth
// provider; the `stub_identity` cookie on its origin says who signs in.
import { expect, type BrowserContext, type Page } from '@playwright/test';

export const STUB = 'http://127.0.0.1:4180';

export type StubIdentity = {
	id: string;
	login?: string;
	name?: string;
	email?: string | null;
	verified?: boolean;
	cancel?: boolean;
	repos?: {
		name: string;
		description?: string | null;
		fork?: boolean;
		size?: number;
		pushed_at?: string;
		language?: string | null;
	}[];
};

/** A fresh identity per test run, so parallel projects never collide on handles. */
export function freshIdentity(over: Partial<StubIdentity> = {}): StubIdentity & { handle: string } {
	const n = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
	const handle = `t_${n}`.slice(0, 20);
	return {
		id: `9${Date.now()}${Math.floor(Math.random() * 1e6)}`,
		login: handle,
		name: 'Test Builder',
		email: `${handle}@example.test`,
		verified: true,
		handle,
		...over
	};
}

export async function useIdentity(context: BrowserContext, identity: StubIdentity) {
	// Each test is its own "visitor": the sign-in limit (10 a minute per IP) would otherwise trip
	// when the three widths run in parallel. Local workerd keeps this header; Cloudflare's edge
	// overwrites it in production.
	const ip = `10.${rand255()}.${rand255()}.${rand255()}`;
	await context.setExtraHTTPHeaders({ 'cf-connecting-ip': ip });
	await context.addCookies([
		{
			name: 'stub_identity',
			value: Buffer.from(JSON.stringify(identity)).toString('base64url'),
			url: STUB
		}
	]);
}

const rand255 = () => Math.floor(Math.random() * 255);

/** Waits until Svelte has hydrated, so typed values reach component state. */
export async function hydrated(page: Page) {
	await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
}

/** Sign-in page → provider → stub OAuth → back on Cleed. */
export async function signIn(page: Page, provider = 'GitHub') {
	await page.goto('/signin');
	await hydrated(page);
	await page.getByRole('button', { name: `Continue with ${provider}` }).click();
}

/** Onboarding keeps the member in the flow: no top-bar links, navigation, banners or footer. */
export async function expectNoWayOut(page: Page) {
	await expect(page.locator('header.topbar a, header.topbar button')).toHaveCount(0);
	await expect(page.getByRole('navigation')).toHaveCount(0);
	await expect(page.getByRole('contentinfo')).toHaveCount(0);
	await expect(page.getByRole('searchbox')).toHaveCount(0);
}

/** Onboarding steps 1–5 for an adult, ending on the first post's page. */
export async function onboardAdult(
	page: Page,
	handle: string,
	opts: { importRepo?: boolean } = {}
) {
	await expect(page).toHaveURL(/\/onboarding\/1$/);
	await hydrated(page);
	await expectNoWayOut(page);
	await page.getByLabel('Birth month').selectOption('03');
	await page.getByLabel('Birth year').selectOption('2000');
	await page.getByRole('checkbox', { name: 'This is my real date of birth' }).check();
	await page.getByLabel('Handle').fill(handle);
	await page.getByLabel('Display name').fill('Test Builder');
	await page.getByRole('checkbox', { name: /I agree to the Terms of Service/ }).check();
	await page
		.getByRole('checkbox', { name: 'I consent to Cleed using this data for these purposes' })
		.check();
	await page.getByRole('button', { name: 'Continue' }).click();

	await expect(page).toHaveURL(/\/onboarding\/2$/);
	await expectNoWayOut(page);
	const chips = page.locator('fieldset').first().getByRole('button');
	for (let i = 0; i < 3; i++) await chips.nth(i).click();
	await page.getByRole('button', { name: 'Continue' }).click();

	await expect(page).toHaveURL(/\/onboarding\/3$/);
	if (opts.importRepo) {
		await page.getByRole('checkbox').first().check();
		await page.getByRole('button', { name: /^Import 1 build$/ }).click();
		await page.getByRole('button', { name: 'I understand' }).click();
	} else {
		await page.getByRole('button', { name: /skip/i }).click();
	}

	await expect(page).toHaveURL(/\/onboarding\/4$/);
	await page.getByRole('button', { name: 'Continue' }).click();

	await expect(page).toHaveURL(/\/onboarding\/5$/);
}
