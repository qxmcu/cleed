// Moderation through the real UI: report a member from their profile, then handle it in the
// admin queue with a Track A ban (confirm sheet), confirm it, and act in place from a post's ⋯
// menu with one tap and a 10-second undo. Counts the taps for "handle a report".
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { keyedHash, randomToken } from '../../src/lib/server/keys.ts';
import { ulid } from '../../src/lib/shared/ulid.ts';

type Person = { id: string; token: string; sid: string; handle: string };

async function people(names: string[], roles: Record<string, string> = {}) {
	const key = parseEnv(readFileSync('.dev.vars', 'utf8')).DATA_KEY!;
	const now = Date.now();
	const list: Person[] = await Promise.all(
		names.map(async (name) => {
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
	const sql = list
		.flatMap((u, i) => [
			`INSERT INTO users (id, handle, display_name, status, role, age_band, onboarding_step, created_at, prefs)
			 VALUES ('${u.id}','${u.handle}','${u.handle}','active','${roles[names[i]!] ?? 'member'}','18+',6,${now - 864000000},'{"quietHours":{"enabled":false,"start":"22:00","end":"08:00"}}')`,
			`INSERT INTO sessions (id, user_id, device, expires_at, last_seen) VALUES ('${u.sid}','${u.id}','test',${now + 86400000},${now})`
		])
		.join('; ');
	execFileSync(
		'pnpm',
		['exec', 'wrangler', 'd1', 'execute', 'cleed-db', '--local', '--command', sql],
		{
			stdio: 'ignore'
		}
	);
	return list;
}

function sql(command: string) {
	return execFileSync(
		'pnpm',
		['exec', 'wrangler', 'd1', 'execute', 'cleed-db', '--local', '--json', '--command', command],
		{ encoding: 'utf8' }
	);
}

async function signIn(context: BrowserContext, origin: string, person: Person) {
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
}

async function ready(page: Page) {
	await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
}

test('report a member, then Track A ban and confirm from the queue', async ({
	browser,
	baseURL
}, info) => {
	test.setTimeout(90_000);
	const origin = new URL(baseURL!).origin;
	const [reporter, member, admin, second] = await people(['rep', 'mem', 'adm', 'sec'], {
		adm: 'admin',
		sec: 'admin'
	});
	const contexts: BrowserContext[] = [];
	const open = async (p: Person) => {
		const context = await browser.newContext({
			baseURL: origin,
			viewport: info.project.use.viewport
		});
		contexts.push(context);
		await signIn(context, origin, p);
		return context.newPage();
	};
	try {
		// The reporter opens the member's profile and reports them.
		const r = await open(reporter!);
		await r.goto('/@' + member!.handle);
		await ready(r);
		await r.getByRole('button', { name: 'More actions' }).first().click();
		await r.getByRole('menuitem', { name: 'Report' }).click();
		await r.getByRole('radio', { name: 'Impersonation', exact: true }).check();
		await r.getByRole('button', { name: 'Next' }).click();
		await r.getByLabel(/Anything a moderator should know/).fill('Pretends to be a known builder');
		await r.getByRole('button', { name: 'Send report' }).click();
		await expect(r.getByText('Thanks. A human will look at it.')).toBeVisible();

		// The admin's bell shows the new report.
		const a = await open(admin!);
		// The alert is written after the response (waitUntil), so reload until it lands.
		await expect(async () => {
			await a.goto('/notifications?tab=mod');
			await expect(a.getByText(/New report to review|new reports to review/)).toBeVisible({
				timeout: 1000
			});
		}).toPass({ timeout: 10_000 });

		// Handle it: open the queue (item preselected), tap Track A ban, confirm. Count the taps.
		let taps = 0;
		await a.goto('/admin/queue?filter=reports');
		await ready(a);
		const row = a.getByRole('button', { name: new RegExp('@' + member!.handle) });
		await expect(row).toBeVisible();
		if (!(await a.getByRole('heading', { name: member!.handle }).isVisible())) {
			await row.click();
			taps++;
		}
		await expect(a.getByText('Impersonation ×1')).toBeVisible();
		await expect(a.getByText('“Pretends to be a known builder”')).toBeVisible();
		await expect(a.getByText(/0 active strikes/)).toBeVisible();
		await a.getByRole('button', { name: 'Track A ban' }).click();
		taps++;
		const sheet = a.getByRole('dialog', { name: 'Track A ban' });
		await expect(sheet.getByLabel('Severe violation')).toHaveValue('impersonation');
		await sheet.getByRole('button', { name: 'Ban now' }).click();
		taps++;
		await expect(a.getByText('Track A ban applied')).toBeVisible();
		expect(taps).toBeLessThanOrEqual(3);
		info.annotations.push({ type: 'taps', description: `handle a report: ${taps}` });

		const status = JSON.parse(sql(`SELECT status FROM users WHERE id = '${member!.id}'`));
		expect(status[0].results[0].status).toBe('banned');

		// A different admin confirms it from the Track A filter, with the countdown visible.
		const b = await open(second!);
		await b.goto('/admin/queue?filter=confirmation');
		await ready(b);
		await b.getByRole('button', { name: new RegExp('@' + member!.handle) }).click();
		await expect(b.getByRole('timer').first()).toBeVisible();
		await b.getByRole('button', { name: 'Confirm ban' }).click();
		await expect(b.getByText('Track A ban confirmed')).toBeVisible();
		const confirmed = JSON.parse(
			sql(`SELECT confirmed_at FROM moderation_cases WHERE user_id = '${member!.id}'`)
		);
		expect(confirmed[0].results[0].confirmed_at).toBeGreaterThan(0);
	} finally {
		await Promise.all(contexts.map((c) => c.close()));
	}
});

test('moderate in place from a post menu, with undo', async ({ browser, baseURL }, info) => {
	test.setTimeout(60_000);
	const origin = new URL(baseURL!).origin;
	const [author, admin] = await people(['aut', 'mod'], { mod: 'admin' });
	const post = ulid();
	const now = Date.now();
	sql(
		`INSERT INTO posts (id, author_id, type, title, body, body_masked, flair, slug, last_activity_at, created_at)
		 VALUES ('${post}','${author!.id}','post','In place fixture','Body','Body','ask','in-place-fixture',${now},${now})`
	);
	const context = await browser.newContext({
		baseURL: origin,
		viewport: info.project.use.viewport
	});
	try {
		await signIn(context, origin, admin!);
		const page = await context.newPage();
		await page.goto('/p/' + post + '/in-place-fixture');
		await ready(page);
		await page.getByRole('button', { name: 'More actions' }).first().click();
		await page.getByRole('menuitem', { name: 'Moderate' }).click();
		const sheet = page.getByRole('dialog', { name: 'Moderate' });
		await expect(sheet.getByText('No open reports.')).toBeVisible();
		await sheet.getByRole('button', { name: /^Hold/ }).click();
		// Undo within 10 s: nothing is sent.
		await page.getByRole('button', { name: 'Undo' }).click();
		await page.waitForTimeout(500);
		let row = JSON.parse(sql(`SELECT status FROM posts WHERE id = '${post}'`));
		expect(row[0].results[0].status).toBe('live');
		// Hold again and let it commit.
		await page.getByRole('button', { name: 'More actions' }).first().click();
		await page.getByRole('menuitem', { name: 'Moderate' }).click();
		await sheet.getByRole('button', { name: /^Hold/ }).click();
		await expect
			.poll(
				() => JSON.parse(sql(`SELECT status FROM posts WHERE id = '${post}'`))[0].results[0].status,
				{
					timeout: 15_000
				}
			)
			.toBe('held');
		row = JSON.parse(
			sql(
				`SELECT count(*) AS n FROM notifications WHERE user_id = '${author!.id}' AND type = 'mod_action'`
			)
		);
		expect(row[0].results[0].n).toBe(1);
	} finally {
		await context.close();
	}
});
