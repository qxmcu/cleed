import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { expect, test, type BrowserContext } from '@playwright/test';
import { keyedHash, randomToken } from '../../src/lib/server/keys.ts';
import { ulid } from '../../src/lib/shared/ulid.ts';

test('flow 8: report, logged human removal, appeal and independent restoration', async ({
	page,
	browser,
	baseURL
}) => {
	test.setTimeout(60_000);
	page.setDefaultTimeout(10_000);
	const origin = new URL(baseURL!).origin;
	const now = Date.now();
	const key = parseEnv(readFileSync('.dev.vars', 'utf8')).DATA_KEY;
	if (!key) throw new Error('Missing E2E signing key');
	const people = await Promise.all(
		['reporter', 'member', 'admin', 'reviewer'].map(async (name) => {
			const id = ulid();
			const token = randomToken(32);
			return {
				id,
				token,
				sid: await keyedHash(key, 'session', token),
				handle: name + id.slice(-8).toLowerCase()
			};
		})
	);
	const [reporter, author, admin, reviewer] = people as [
		(typeof people)[number],
		(typeof people)[number],
		(typeof people)[number],
		(typeof people)[number]
	];
	const post = ulid();
	const sql = people
		.flatMap((user, i) => [
			`INSERT INTO users (id, handle, display_name, status, role, age_band, onboarding_step, created_at)
		 VALUES ('${user.id}','${user.handle}','${user.handle}','active','${i > 1 ? 'admin' : 'member'}','18+',6,${now - 864000000})`,
			`INSERT INTO sessions (id, user_id, device, expires_at, last_seen) VALUES ('${user.sid}','${user.id}','test',${now + 86400000},${now})`
		])
		.concat(
			`INSERT INTO posts (id, author_id, type, title, body, body_masked, flair, slug, last_activity_at, created_at)
		 VALUES ('${post}','${author.id}','post','Review fixture','A project update','A project update','ask','review-fixture',${now},${now})`
		)
		.join('; ');
	execFileSync(
		'pnpm',
		['exec', 'wrangler', 'd1', 'execute', 'cleed-db', '--local', '--command', sql],
		{ stdio: 'ignore' }
	);
	const contexts: BrowserContext[] = [];
	async function signIn(context: BrowserContext, person: (typeof people)[number]) {
		await context.addCookies([
			{
				name: '__Host-cleed_session',
				value: person.token,
				domain: new URL(origin).hostname,
				path: '/',
				secure: true,
				httpOnly: true,
				sameSite: 'Lax'
			}
		]);
		await context.request.get(origin + '/');
		const csrf = (await context.cookies()).find(
			(cookie) => cookie.name === '__Host-cleed_csrf'
		)!.value;
		return { 'x-csrf-token': csrf, origin };
	}
	async function open(person: (typeof people)[number]) {
		const context = await browser.newContext({ baseURL: origin });
		contexts.push(context);
		const headers = await signIn(context, person);
		return { context, headers };
	}
	const url = '/p/' + post + '/review-fixture';
	try {
		expect((await page.request.get('/admin')).status()).toBe(401);
		const report = await open(reporter);
		expect((await report.context.request.get('/admin')).status()).toBe(403);
		const reported = await report.context.request.post('/api/reports', {
			headers: report.headers,
			data: { target: 'post:' + post, reason: 'spam', note: 'Review requested' }
		});
		expect(reported.status()).toBe(201);
		await signIn(page.context(), admin);
		// The queue opens the reported post with the report, its reason and the suggested rule.
		await page.goto('/admin/queue?filter=reports&item=' + encodeURIComponent('post:' + post));
		await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
		await expect(page.getByText('Spam or scam ×1').first()).toBeVisible();
		await page
			.getByRole('button', { name: /^Remove/ })
			.first()
			.click();
		await page.getByRole('dialog').getByRole('button', { name: 'Remove post' }).click();
		// The removal is sent once the 10-second undo window closes.
		const removalId = async () => {
			const res = await page.request.get('/api/admin/users/' + author.id);
			const body = (await res.json()) as { actions?: { id: string; action: string }[] };
			return body.actions?.find((entry) => entry.action === 'remove')?.id ?? null;
		};
		await expect.poll(removalId, { timeout: 20_000 }).not.toBeNull();
		const log = await page.request.get('/api/modlog?action=remove');
		expect(JSON.stringify(await log.json())).not.toContain(author.handle);
		const id = (await removalId())!;

		const member = await open(author);
		const appealPage = await member.context.newPage();
		await appealPage.goto('/appeal/' + id);
		await appealPage.getByLabel('Explain the context').fill('This was a project update.');
		await appealPage.getByRole('button', { name: 'Send appeal' }).click();
		await expect(appealPage.getByText('A human will review this within 7 days.')).toBeVisible();

		const second = await open(reviewer);
		const reviewed = await second.context.request.post('/api/admin/appeals/resolve', {
			headers: second.headers,
			data: { decision: id, outcome: 'overturned', reason: 'Project context verified' }
		});
		expect(reviewed.status()).toBe(200);
		await appealPage.reload();
		await expect(appealPage.getByText('Your appeal was approved.')).toBeVisible();
		await page.goto(url);
		await expect(page.getByRole('heading', { name: 'Review fixture' })).toBeVisible();
	} finally {
		await Promise.all(contexts.map((context) => context.close()));
	}
});
