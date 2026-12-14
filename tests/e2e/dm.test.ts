// Direct messages at 360, 768 and 1440 px: the Messages checkpoint, a request that the receiver
// accepts, chatting with a reaction, reporting a message, and blocking; then the teen rules (no
// Message button for an adult on a teen profile, teens who follow each other chat with the
// safety notice and links off).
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

test('request, accept, chat, react, report and block', async ({ browser, baseURL }, info) => {
	test.setTimeout(150_000);
	const origin = new URL(baseURL!).origin;
	const [alice, bob] = await people(['dma', 'dmb']);
	agreeToDmTerms([bob!]);
	const contexts: BrowserContext[] = [];
	const open = async (p: Person) => {
		const context = await browser.newContext({
			baseURL: origin,
			viewport: info.project.use.viewport
		});
		contexts.push(context);
		// A test IP per member, so parallel tests don't share the per-IP write limit.
		await context.setExtraHTTPHeaders({
			'cf-connecting-ip': `198.51.100.${contexts.length}${info.parallelIndex}`
		});
		await signInAs(context, origin, p);
		return context.newPage();
	};
	try {
		// Alice opens Bob's profile, passes the Messages checkpoint, and sends a request.
		const a = await open(alice!);
		await a.goto('/@' + bob!.handle);
		await ready(a);
		await a.getByRole('link', { name: 'Message', exact: true }).click();
		await ready(a);
		await expect(a.getByRole('button', { name: 'Continue to Messages' })).toBeVisible();
		await a.getByRole('checkbox').check();
		await a.getByRole('button', { name: 'Continue to Messages' }).click();
		await a.getByLabel('Your message').fill('Hi Bob, I liked your build. Can I ask about it?');
		await a.getByRole('button', { name: 'Send request' }).click();
		await expect(a).toHaveURL(/\/messages\/[0-9A-Z]{26}$/);
		await expect(a.getByText('Hi Bob, I liked your build.')).toBeVisible();
		expect(await noOverflow(a)).toBe(true);

		// Bob sees the request with Accept / Decline / Block / Report and accepts it.
		const b = await open(bob!);
		await b.goto('/messages?folder=requests');
		await ready(b);
		await b
			.getByRole('link', { name: new RegExp(alice!.handle) })
			.first()
			.click();
		await ready(b);
		const request = b.getByRole('region', { name: 'Message request' });
		for (const name of ['Accept', 'Decline', 'Block', 'Report']) {
			await expect(request.getByRole('button', { name, exact: true })).toBeVisible();
		}
		await request.getByRole('button', { name: 'Accept', exact: true }).click();
		await expect(request).toHaveCount(0);

		// Bob replies; Alice gets it without reloading (the relay socket, or polling without it).
		await b.getByLabel('Message', { exact: true }).fill('Sure, ask away');
		await b.getByRole('button', { name: 'Send', exact: true }).click();
		// The inbox preview now updates live too, so look inside the conversation itself.
		const thread = (p: typeof a) => p.getByRole('list', { name: 'Messages' });
		await expect(thread(b).getByText('Sure, ask away')).toBeVisible();
		await expect(thread(a).getByText('Sure, ask away')).toBeVisible({ timeout: 25_000 });

		// Alice reacts to Bob's message; Bob sees the reaction.
		const bobsMessage = a.getByRole('listitem').filter({ hasText: 'Sure, ask away' });
		await bobsMessage.getByRole('button', { name: 'Message options' }).click();
		await a.getByRole('menuitem', { name: '👍 React' }).click();
		await expect(bobsMessage.getByLabel('Reactions')).toContainText('👍 1');
		await expect(
			b.getByRole('listitem').filter({ hasText: 'Sure, ask away' }).getByLabel('Reactions')
		).toContainText('👍 1', { timeout: 25_000 });

		// Bob reports Alice's first message.
		const first = b.getByRole('listitem').filter({ hasText: 'Hi Bob' });
		await first.getByRole('button', { name: 'Message options' }).click();
		await b.getByRole('menuitem', { name: 'Report' }).click();
		await b.getByRole('radio', { name: 'Spam or scam', exact: true }).check();
		await b.getByRole('button', { name: 'Next' }).click();
		await b.getByRole('button', { name: 'Send report' }).click();
		await expect(b.getByText('Thanks. A human will look at it.')).toBeVisible();
		await b.getByRole('button', { name: 'Close', exact: true }).last().click();

		// Bob blocks Alice: neither side can send any more.
		await b.getByRole('button', { name: 'Conversation options' }).click();
		await b.getByRole('menuitem', { name: new RegExp('^Block ') }).click();
		await b.getByRole('button', { name: 'Block', exact: true }).click();
		await expect(b.getByText('You can’t message each other.')).toBeVisible();
		await expect(b.getByLabel('Message', { exact: true })).toHaveCount(0);
		await a.reload();
		await ready(a);
		await expect(a.getByLabel('Message', { exact: true })).toHaveCount(0);
		expect(await noOverflow(b)).toBe(true);
	} finally {
		await Promise.all(contexts.map((c) => c.close()));
	}
});

test('teen rules: no Message for adults, teens who follow each other chat safely', async ({
	browser,
	baseURL
}, info) => {
	test.setTimeout(120_000);
	const origin = new URL(baseURL!).origin;
	const [adult, t1, t2] = await people(['dmad', 'dmt1', 'dmt2'], {
		ages: { dmt1: '14-17', dmt2: '14-17' }
	});
	agreeToDmTerms([adult!, t1!, t2!]);
	d1(
		`INSERT INTO follows (follower_id, followee_type, followee_id) VALUES ('${t1!.id}','user','${t2!.id}'), ('${t2!.id}','user','${t1!.id}')`
	);
	const contexts: BrowserContext[] = [];
	const open = async (p: Person) => {
		const context = await browser.newContext({
			baseURL: origin,
			viewport: info.project.use.viewport
		});
		contexts.push(context);
		// A test IP per member, so parallel tests don't share the per-IP write limit.
		await context.setExtraHTTPHeaders({
			'cf-connecting-ip': `198.51.100.${contexts.length}${info.parallelIndex}`
		});
		await signInAs(context, origin, p);
		return context.newPage();
	};
	try {
		// The adult sees no Message button on a teen profile, and the direct link refuses.
		const a = await open(adult!);
		await a.goto('/@' + t1!.handle);
		await ready(a);
		await expect(a.getByRole('button', { name: /Follow/ }).first()).toBeVisible();
		await expect(a.getByRole('link', { name: 'Message', exact: true })).toHaveCount(0);
		await a.goto('/messages/new?to=' + t1!.handle);
		await expect(a.getByText(`You can’t message @${t1!.handle}.`)).toBeVisible();

		// Teens who follow each other: the safety notice shows and links are off.
		const t = await open(t1!);
		await t.goto('/messages/new?to=' + t2!.handle);
		await ready(t);
		await expect(t.getByText('Links are off in teen chats.')).toBeVisible();
		await t.getByLabel('Your message').fill('hey, want to pair on the robotics build?');
		await t.getByRole('button', { name: 'Send request' }).click();
		await expect(t).toHaveURL(/\/messages\/[0-9A-Z]{26}$/);
		await expect(t.getByText(/Never share your address, school or photos/)).toBeVisible();
		expect(await noOverflow(t)).toBe(true);
	} finally {
		await Promise.all(contexts.map((c) => c.close()));
	}
});
