// Feedback forms at 360, 768 and 1440 px (build-spec › Feedback forms): the author makes a form
// from a template, a signed-out visitor answers it (with the human check), the author reads the
// answers, writes the AI report, shares it through a view-only link, and copies the README badge.
import { expect, test } from '@playwright/test';
import { d1, people, signInAs } from './seeded.ts';
import { ulid } from '#lib/shared/ulid.ts';

test('make a form, answer it signed out, write and share the report', async ({
	browser,
	baseURL
}) => {
	test.setTimeout(120_000);
	const origin = new URL(baseURL!).origin;
	const [author] = await people(['fa']);
	const build = ulid();
	const name = `Tally ${build.slice(-5)}`;
	const now = Date.now();
	d1(
		`INSERT INTO posts (id, author_id, type, title, body, body_masked, body_html, body_html_masked, flair, last_activity_at, created_at, slug)
		 VALUES ('${build}', '${author!.id}', 'build', '${name}', 'Body', 'Body', '<p>Body</p>', '<p>Body</p>', 'show_and_tell', ${now}, ${now}, 'tally');
		 INSERT INTO builds (post_id, name, one_liner, links) VALUES ('${build}', '${name}', 'A habit tracker', '{}')`
	);

	const actx = await browser.newContext();
	await signInAs(actx, origin, author!);
	const a = await actx.newPage();
	await a.goto(`/forms/new?build=${build}`);
	await a.locator('html[data-hydrated]').waitFor({ state: 'attached' });
	await expect(a.getByRole('heading', { name: 'New feedback form', level: 1 })).toBeVisible();
	await a.getByRole('textbox', { name: 'Title', exact: true }).fill('Tally first impressions');
	// The default template: rating, two long answers, one choice.
	await expect(a.getByLabel('Question 1 text')).toHaveValue('How useful is this to you?');
	await a.getByRole('button', { name: 'Create form' }).click();
	await expect(a).toHaveURL(/\/forms\/[0-9A-Z]{26}$/);
	await expect(a.getByRole('heading', { name: 'Tally first impressions', level: 1 })).toBeVisible();
	const link = await a.getByLabel('Form link').inputValue();
	expect(link).toMatch(/\/f\/[A-Za-z0-9_-]{12}$/);
	await expect(a.getByLabel('Markdown')).toHaveValue(
		/\[!\[Give feedback on Tally .* on Cleed\]\(.*\/badge\/feedback\.svg\)\]\(.*\/f\//
	);
	await expect(a.getByRole('button', { name: 'Write report' })).toBeDisabled();
	expect(await a.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
		true
	);

	// Three visitors answer.
	const slug = new URL(link).pathname;
	for (const [n, liked] of [
		[4, 'The streak view'],
		[2, 'Not much yet'],
		[5, 'Fast and simple']
	] as const) {
		const vctx = await browser.newContext();
		const v = await vctx.newPage();
		await v.goto(slug);
		await v.locator('html[data-hydrated]').waitFor({ state: 'attached' });
		await expect(
			v.getByRole('heading', { name: 'Tally first impressions', level: 1 })
		).toBeVisible();
		await expect(v.getByText('Your answers go to the builder without your name.')).toBeVisible();
		// Required questions are checked before anything is stored.
		await v.getByRole('button', { name: 'Send answers' }).click();
		await expect(v.getByText('Answer “How useful is this to you?”.')).toBeVisible();
		await v.getByRole('radio', { name: String(n), exact: true }).check();
		await v.getByLabel(/What did you like most\?/).fill(liked);
		await v.getByRole('radio', { name: 'Yes' }).check();
		await v.getByRole('button', { name: 'Send answers' }).click();
		await expect(v.getByRole('heading', { name: 'Thanks, your answers were sent.' })).toBeVisible();
		expect(await v.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
			true
		);
		await vctx.close();
	}

	await a.reload();
	await expect(a.getByText('3 answers', { exact: false }).first()).toBeVisible();
	await expect(a.getByText('Fast and simple')).toBeVisible();
	await a.getByRole('button', { name: 'Write report' }).click();
	await expect(a.getByRole('heading', { name: 'Summary', level: 2 })).toBeVisible();
	await expect(a.getByRole('heading', { name: 'What people liked', level: 2 })).toBeVisible();
	await expect(a.getByRole('button', { name: 'Update report' })).toBeDisabled();
	await a.getByText('Share a view-only link to this report').click();
	const reportLink = a.getByLabel('Report link');
	await expect(reportLink).toHaveValue(/\/r\/[A-Za-z0-9_-]{24}$/);
	const shared = new URL(await reportLink.inputValue()).pathname;

	const sctx = await browser.newContext();
	const s = await sctx.newPage();
	await s.goto(shared);
	await expect(s.getByRole('heading', { name: 'Tally first impressions', level: 1 })).toBeVisible();
	await expect(s.getByRole('heading', { name: 'Requested fixes', level: 2 })).toBeVisible();
	// The shared view shows the summary and counts, never the answers themselves.
	await expect(s.getByText('Fast and simple')).toHaveCount(0);
	const badge = await s.request.get('/badge/feedback.svg');
	expect(badge.headers()['content-type']).toBe('image/svg+xml; charset=utf-8');
	expect(badge.headers()['set-cookie']).toBeUndefined();
	await sctx.close();
	await actx.close();
});
