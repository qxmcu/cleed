// Key user flow 10: turn on push. Trigger (first post) → Cleed's explainer sheet → browser
// prompt → subscribe → test notification → "You're all set". Denied → offer Telegram.
// Headless Chromium has no push service, so PushManager.subscribe returns a subscription
// with real P-256 keys whose endpoint is the stub push host; the server-side path (allowlist,
// storage, RFC 8291 encryption, VAPID, delivery) runs for real against the stub.
import { expect, test, type Page } from '@playwright/test';
import { freshIdentity, onboardAdult, signIn, STUB, useIdentity } from './helpers.ts';

async function fakePushService(page: Page) {
	await page.addInitScript(() => {
		const b64url = (buf: ArrayBuffer) =>
			btoa(String.fromCharCode(...new Uint8Array(buf)))
				.replace(/\+/g, '-')
				.replace(/\//g, '_')
				.replace(/=+$/, '');
		let current: unknown = null;
		PushManager.prototype.getSubscription = async () => current as PushSubscription | null;
		PushManager.prototype.subscribe = async () => {
			const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
				'deriveBits'
			]);
			const raw = await crypto.subtle.exportKey('raw', pair.publicKey);
			const json = {
				endpoint: `https://push.stub/ok-${crypto.randomUUID()}`,
				expirationTime: null,
				keys: {
					p256dh: b64url(raw),
					auth: b64url(crypto.getRandomValues(new Uint8Array(16)).buffer)
				}
			};
			current = { ...json, toJSON: () => json, unsubscribe: async () => true };
			return current as PushSubscription;
		};
	});
}

async function firstPost(page: Page, context: import('@playwright/test').BrowserContext) {
	const who = freshIdentity();
	await useIdentity(context, who);
	await signIn(page);
	await onboardAdult(page, who.handle);
	await page.getByLabel('Say hi').fill('Hello from flow 10.');
	await page.getByRole('button', { name: 'Post', exact: true }).click();
	await page.getByRole('button', { name: 'I understand' }).click(); // Legal checkpoint 7, once
	await expect(page).toHaveURL(/\?welcome=1$/);
	return page.getByRole('dialog', { name: 'Want to know when someone gives feedback?' });
}

test('granting permission subscribes this device and sends a test push', async ({
	page,
	context
}) => {
	await context.grantPermissions(['notifications']);
	await fakePushService(page);
	const sheet = await firstPost(page, context);
	await expect(sheet).toBeVisible();
	const before = Date.now();
	await sheet.getByRole('button', { name: 'Turn on notifications' }).click();
	await expect(page.getByRole('dialog', { name: 'You’re all set' })).toBeVisible();

	// The stub push service received an encrypted aes128gcm message with a VAPID header.
	const log = (await (await page.request.get(`${STUB}/__log`)).json()) as {
		kind: string;
		path: string;
		headers: Record<string, string>;
		at: number;
	}[];
	const push = log.find((l) => l.path.startsWith('/push.stub/') && l.at >= before);
	expect(push).toBeTruthy();
	expect(push!.headers['content-encoding']).toBe('aes128gcm');
	expect(push!.headers['authorization']).toMatch(/^vapid t=.+, k=.+/);

	// Asked once: the prompt does not come back on the next visit.
	await page.goto(page.url());
	await expect(page.getByRole('dialog', { name: /gives feedback/ })).toBeHidden();
});

test('a denied prompt offers Telegram instead', async ({ page, context }) => {
	await page.addInitScript(() => {
		Notification.requestPermission = async () => 'denied';
	});
	const sheet = await firstPost(page, context);
	await sheet.getByRole('button', { name: 'Turn on notifications' }).click();
	const denied = page.getByRole('dialog', { name: 'Notifications are blocked' });
	await expect(denied).toBeVisible();
	await expect(denied.getByRole('link', { name: 'Connect Telegram' })).toHaveAttribute(
		'href',
		'/settings/connections'
	);
});
