// Communities at 360, 768 and 1440 px: the directory with the ten official communities, joining
// from a community page, posting there with the rules box, and (flow 9) an admin creating a
// community with the Moderator Agreement.
import { expect, test } from '@playwright/test';
import { people, signInAs } from './seeded.ts';

test('browse, join, post in a community, and create one (flow 9)', async ({
	browser,
	baseURL
}, info) => {
	test.setTimeout(120_000);
	const origin = new URL(baseURL!).origin;

	const visitor = await browser.newContext();
	const v = await visitor.newPage();
	await v.goto('/c');
	await expect(v.getByRole('heading', { name: 'Communities', level: 1 })).toBeVisible();
	for (const name of ['Technology', 'Programming', 'Cybersecurity', 'AskTech', 'Memes']) {
		await expect(v.getByRole('heading', { name, level: 3 }).getByRole('link')).toBeVisible();
	}
	await expect(v.getByRole('link', { name: 'Create a community' })).toHaveCount(0);
	expect(await v.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
		true
	);
	await visitor.close();

	const [member, admin] = await people(['cm', 'ca'], { roles: { ca: 'admin' } });
	const ctx = await browser.newContext();
	await signInAs(ctx, origin, member!);
	const p = await ctx.newPage();
	await p.goto('/c/asktech');
	await p.locator('html[data-hydrated]').waitFor({ state: 'attached' });
	await p.getByRole('button', { name: 'Join', exact: true }).click();
	// AskTech has rules: the join dialog asks for the tick first (unticked by default).
	const dialog = p.getByRole('dialog', { name: 'Join AskTech' });
	const tick = dialog.getByRole('checkbox', { name: 'I accept the rules of c/asktech' });
	await expect(tick).not.toBeChecked();
	await dialog.getByRole('button', { name: 'Join', exact: true }).click();
	await expect(dialog.getByText('Tick the box to accept the rules.')).toBeVisible();
	await tick.check();
	await dialog.getByRole('button', { name: 'Join', exact: true }).click();
	await expect(p.getByRole('button', { name: /Joined/ })).toBeVisible();
	await p.getByRole('button', { name: 'Rules (3)' }).click();
	await expect(p.locator('#rules-box').getByText('No question is too basic')).toBeVisible();
	await p.getByRole('link', { name: 'Post in AskTech' }).click();
	await expect(p).toHaveURL(/\/new\?community=/);
	await p.locator('html[data-hydrated]').waitFor({ state: 'attached' });
	await expect(p.getByText('AskTech rules (3)')).toBeVisible();
	const text = `How do I learn Rust fast ${info.project.name.replace(/\W/g, '')} ${Date.now()}`;
	await p.getByLabel('Body').fill(text);
	await p.getByRole('button', { name: 'Ask', exact: true }).click();
	// Every community post picks one of the community's own flairs too.
	await p.getByRole('button', { name: 'Post', exact: true }).last().click();
	await expect(p.getByText('Pick a flair for this community.')).toBeVisible();
	await p
		.getByRole('group', { name: 'Community flair (required)' })
		.getByRole('button', { name: 'Question' })
		.click();
	await p.getByRole('button', { name: 'Post', exact: true }).last().click();
	await expect(p).toHaveURL(/\/p\/[0-9A-Z]{26}\//);
	await p.goto('/c/asktech?sort=new');
	await expect(p.getByText(text)).toBeVisible();
	await expect(
		p.getByRole('article').filter({ hasText: text }).getByText('Question', { exact: true })
	).toBeVisible();
	await p
		.getByRole('tab', { name: 'About' })
		.or(p.getByRole('link', { name: 'About' }))
		.first()
		.click();
	await expect(p.getByRole('heading', { name: 'Rules' })).toBeVisible();
	await ctx.close();

	const actx = await browser.newContext();
	await signInAs(actx, origin, admin!);
	const a = await actx.newPage();
	await a.goto('/c');
	await a.getByRole('link', { name: 'Create a community' }).click();
	await a.locator('html[data-hydrated]').waitFor({ state: 'attached' });
	const name = `Club ${info.project.name.slice(0, 5)}${Date.now().toString(36).slice(-4)}`.slice(
		0,
		21
	);
	await a.getByLabel('Name').fill(name);
	await a.getByLabel('One-liner').fill('A test community');
	await a.getByLabel('Category').selectOption('other');
	await a.getByRole('button', { name: 'Add a rule' }).click();
	await a.getByLabel('Rule 1 title').fill('Be nice');
	await a.getByLabel('Rule 1 explanation').fill('No insults.');
	await a.getByRole('button', { name: 'Preview' }).click();
	const agree = a.getByRole('checkbox', { name: 'I accept the Moderator Agreement (v1.0)' });
	await expect(agree).not.toBeChecked();
	await expect(a.getByRole('button', { name: 'Create community' })).toBeDisabled();
	await agree.check();
	await a.getByRole('button', { name: 'Create community' }).click();
	await expect(a).toHaveURL(/\/c\/club-/);
	await expect(a.getByRole('heading', { name, level: 1 })).toBeVisible();
	await expect(a.getByRole('link', { name: 'Mod tools' })).toBeVisible();
	await actx.close();
});

test('mods manage flairs on the Flairs tab', async ({ browser, baseURL }, info) => {
	const origin = new URL(baseURL!).origin;
	const [admin] = await people(['cfa'], { roles: { cfa: 'admin' } });
	const ctx = await browser.newContext();
	await signInAs(ctx, origin, admin!);
	const p = await ctx.newPage();
	await p.goto('/c/memes/mod?tab=flairs');
	await p.locator('html[data-hydrated]').waitFor({ state: 'attached' });
	await expect(p.getByRole('heading', { name: 'Post flairs' })).toBeVisible();
	const name = `Fan ${info.project.name.slice(0, 5)}${Date.now().toString(36).slice(-3)}`;
	const add = p.locator('form').filter({ has: p.getByLabel('New user flair') });
	await add.getByLabel('New user flair').fill(name);
	await add.getByLabel('Reason').fill('Adding a flair');
	await add.getByRole('button', { name: 'Add flair' }).click();
	await expect(p.getByRole('status').getByText('Saved.')).toBeVisible();
	await p.goto('/c/memes?tab=about');
	await expect(p.getByRole('heading', { name: /User flairs/ })).toBeVisible();
	await expect(p.locator('.flair-list').getByText(name, { exact: true })).toBeVisible();
	await ctx.close();
});
