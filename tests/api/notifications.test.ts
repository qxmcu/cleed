// Bell, settings, Web Push, Telegram, Discord, quiet hours and the signed jobs
// (build-spec › Notifications; API › Notifications).
import { createECDH, generateKeyPairSync } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { b64url } from '#lib/server/keys.ts';
import { notify } from '#lib/server/notify/notify.ts';
import { releaseTime } from '#lib/server/notify/deliver.ts';
import { bundle, flushOutbox } from '#lib/server/notify/flush.ts';
import { signJob } from '#lib/server/jobs.ts';
import { decrypt } from '#lib/server/crypto.ts';
import { createTestEnv, type TestEnv } from '../helpers/env.ts';
import { count, createUser } from '../helpers/fixtures.ts';
import { apiClient, type Call } from '../helpers/api.ts';

let env: TestEnv;
let dispose: () => Promise<void>;
let api: Call;
const vapid = JSON.stringify(
	generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).privateKey.export({ format: 'jwk' })
);
beforeAll(async () => {
	({ env, dispose } = await createTestEnv({ VAPID_PRIVATE_KEY: vapid }));
	api = apiClient(env);
});
afterAll(() => dispose());

const QUIET_OFF = { quietHours: { enabled: false, start: '22:00', end: '08:00' } };
function keys() {
	const ecdh = createECDH('prime256v1');
	ecdh.generateKeys();
	return {
		p256dh: b64url.encode(new Uint8Array(ecdh.getPublicKey())),
		auth: b64url.encode(crypto.getRandomValues(new Uint8Array(16)))
	};
}

describe('quiet hours (IST)', () => {
	const at = (h: number, m = 0) => Date.UTC(2026, 11, 12, h, m) - 330 * 60_000; // IST clock time → UTC ms
	it('holds messages between 22:00 and 08:00 IST by default', () => {
		expect(releaseTime({}, at(21, 59))).toBe(at(21, 59));
		expect(releaseTime({}, at(23, 30))).toBe(at(8) + 86_400_000);
		expect(releaseTime({}, at(7, 0))).toBe(at(8));
		expect(releaseTime({}, at(8, 0))).toBe(at(8));
		expect(releaseTime(QUIET_OFF, at(23, 30))).toBe(at(23, 30));
	});
});

describe('bell', () => {
	it('groups upvotes into one unread row and marks read', async () => {
		const owner = await createUser(env, { prefs: QUIET_OFF });
		const a = await createUser(env);
		const b = await createUser(env);
		for (const actor of [a, b]) {
			await notify(env, {
				userId: owner.id,
				type: 'upvote',
				actorId: actor.id,
				target: 'post:X',
				groupKey: 'upvote:post:X',
				text: 'upvoted',
				url: '/p/X/x'
			});
		}
		await notify(env, {
			userId: owner.id,
			type: 'upvote',
			actorId: owner.id,
			target: 'post:X',
			groupKey: 'upvote:post:X',
			text: 'self',
			url: '/p/X/x'
		});
		const list = await (await api('GET', '/notifications', { cookie: owner.cookie })).data();
		expect(list.items).toHaveLength(1);
		expect(list.items[0]).toMatchObject({ type: 'upvote', count: 2, url: '/p/X/x', read: false });
		expect(list.items[0].text).toMatch(/^User \d+ and 1 other upvoted your post$/);
		expect(list.unread).toBe(1);
		await api('POST', '/notifications/read', { cookie: owner.cookie, body: { all: true } });
		expect(
			(await (await api('GET', '/notifications', { cookie: owner.cookie })).data()).unread
		).toBe(0);
		expect((await api('GET', '/notifications')).status).toBe(401);
	});

	it('skips actors the member blocked', async () => {
		const owner = await createUser(env);
		const pest = await createUser(env);
		await env.DB.prepare('INSERT INTO blocks (user_id, blocked_id) VALUES (?, ?)')
			.bind(owner.id, pest.id)
			.run();
		await notify(env, {
			userId: owner.id,
			type: 'follow',
			actorId: pest.id,
			target: 'user:x',
			groupKey: 'follow',
			text: 't',
			url: '/'
		});
		expect(await count(env, 'notifications', 'user_id = ?', owner.id)).toBe(0);
	});
});

describe('settings', () => {
	it('reads and saves event × channel choices, quiet hours and bundling', async () => {
		const u = await createUser(env);
		const s = await (await api('GET', '/me/notify-settings', { cookie: u.cookie })).data();
		expect(s.quietHours).toEqual({ enabled: true, start: '22:00', end: '08:00' });
		expect(s.events.find((e: { type: string }) => e.type === 'upvote').channels).toEqual({
			bell: true
		});
		expect(s.vapidPublicKey).toMatch(/^[A-Za-z0-9_-]{87}$/);
		const bad = await api('PUT', '/me/notify-settings', {
			cookie: u.cookie,
			body: { notify: { upvote: { push: true } } }
		});
		expect(bad.status).toBe(400);
		const ok = await api('PUT', '/me/notify-settings', {
			cookie: u.cookie,
			body: {
				notify: { reply: { push: false } },
				quietHours: { enabled: true, start: '23:00', end: '07:00' },
				bundlePush: false
			}
		});
		expect(ok.status).toBe(200);
		const prefs = JSON.parse(
			(await env.DB.prepare('SELECT prefs FROM users WHERE id = ?')
				.bind(u.id)
				.first<{ prefs: string }>())!.prefs
		);
		expect(prefs).toMatchObject({
			notify: { reply: { push: false } },
			quietHours: { start: '23:00' },
			bundlePush: false
		});
	});
});

describe('web push', () => {
	it('accepts only known push services and records the push consent', async () => {
		const u = await createUser(env);
		const bad = await api('POST', '/push/subscribe', {
			cookie: u.cookie,
			body: { endpoint: 'https://evil.example/x', keys: keys() }
		});
		expect((await bad.data()).error.code).toBe('push_endpoint');
		const ok = await api('POST', '/push/subscribe', {
			cookie: u.cookie,
			body: { endpoint: 'https://push.stub/ok-1', keys: keys() }
		});
		expect(ok.status).toBe(201);
		expect(
			await count(env, 'consents', "user_id = ? AND type = 'push' AND action = 'given'", u.id)
		).toBe(1);
		const test = await (await api('POST', '/push/test', { cookie: u.cookie })).data();
		expect(test).toEqual({ sent: 1, devices: 1 });
	});

	it('bundles due items, sends once per 10 minutes, and deletes subscriptions that return 410', async () => {
		const u = await createUser(env, { prefs: QUIET_OFF });
		await api('POST', '/push/subscribe', {
			cookie: u.cookie,
			body: { endpoint: `https://push.stub/ok-${u.id}`, keys: keys() }
		});
		await api('POST', '/push/subscribe', {
			cookie: u.cookie,
			body: { endpoint: `https://push.stub/gone-${u.id}`, keys: keys() }
		});
		const actor = await createUser(env);
		await notify(env, {
			userId: u.id,
			type: 'reply',
			actorId: actor.id,
			target: 'post:A',
			groupKey: 'reply:post:A',
			text: 'Someone replied',
			url: '/p/A/a'
		});
		expect(await count(env, 'push_subscriptions', 'user_id = ?', u.id)).toBe(1);
		expect(await count(env, 'notify_outbox', 'user_id = ?', u.id)).toBe(0);
		// A second event inside 10 minutes waits for the window to end.
		await notify(env, {
			userId: u.id,
			type: 'reply',
			actorId: actor.id,
			target: 'post:A',
			groupKey: 'reply:post:A',
			text: 'Someone replied',
			url: '/p/A/a'
		});
		const held = await env.DB.prepare('SELECT send_after FROM notify_outbox WHERE user_id = ?')
			.bind(u.id)
			.first<{ send_after: number }>();
		expect(held!.send_after).toBeGreaterThan(Date.now() + 9 * 60_000);
		const stats = await flushOutbox(env, { now: held!.send_after + 1 });
		expect(stats.sent).toBeGreaterThanOrEqual(1);
		expect(await count(env, 'notify_outbox', 'user_id = ?', u.id)).toBe(0);
	});

	it('holds pushes during quiet hours', async () => {
		const u = await createUser(env, {
			prefs: { quietHours: { enabled: true, start: '00:00', end: '23:59' } }
		});
		const actor = await createUser(env);
		await notify(env, {
			userId: u.id,
			type: 'mention',
			actorId: actor.id,
			target: 'post:B',
			text: 'mentioned you',
			url: '/p/B/b'
		});
		const row = await env.DB.prepare('SELECT send_after FROM notify_outbox WHERE user_id = ?')
			.bind(u.id)
			.first<{ send_after: number }>();
		expect(row!.send_after).toBeGreaterThan(Date.now());
	});

	it('words bundles without private content', () => {
		const p = (type: string, group: string | null) => ({ type, text: 't', url: '/p/A/a', group });
		expect(bundle([p('reply', 'g'), p('reply', 'g'), p('reply', 'g')])).toMatchObject({
			body: '3 new replies',
			url: '/p/A/a'
		});
		expect(bundle([p('reply', 'g'), p('mention', null)])).toMatchObject({
			body: '2 new notifications',
			url: '/notifications'
		});
	});
});

describe('telegram', () => {
	it('refuses webhook calls without the secret header', async () => {
		const res = await api('POST', '/telegram/webhook', { body: { message: { text: '/start x' } } });
		expect(res.status).toBe(403);
	});

	it('links a chat through the one-time code and sends there', async () => {
		const u = await createUser(env, { prefs: QUIET_OFF });
		const noConsent = await api('POST', '/me/connections/telegram', {
			cookie: u.cookie,
			body: { action: 'connect' }
		});
		expect((await noConsent.data()).error.code).toBe('consent_required');
		const res = await (
			await api('POST', '/me/connections/telegram', {
				cookie: u.cookie,
				body: { action: 'connect', consent: true }
			})
		).data();
		const code = new URL(res.url).searchParams.get('start')!;
		expect(res.url).toMatch(/^https:\/\/t\.me\/cleed_test_bot\?start=/);
		const hook = await api('POST', '/telegram/webhook', {
			headers: { 'x-telegram-bot-api-secret-token': 'tg-secret' },
			body: { message: { text: `/start ${code}`, chat: { id: 4242, type: 'private' } } }
		});
		expect(hook.status).toBe(200);
		const conn = await env.DB.prepare(
			"SELECT target_enc, active, link_code_hash FROM connections WHERE user_id = ? AND kind = 'telegram'"
		)
			.bind(u.id)
			.first<{ target_enc: string; active: number; link_code_hash: string | null }>();
		expect(conn!.active).toBe(1);
		expect(conn!.link_code_hash).toBeNull();
		expect(await decrypt(conn!.target_enc, env.DATA_KEY)).toBe('4242');
		// The code is single use.
		await api('POST', '/telegram/webhook', {
			headers: { 'x-telegram-bot-api-secret-token': 'tg-secret' },
			body: { message: { text: `/start ${code}`, chat: { id: 9, type: 'private' } } }
		});
		expect(await count(env, 'connections', "user_id = ? AND kind = 'telegram'", u.id)).toBe(1);
		const actor = await createUser(env);
		await notify(env, {
			userId: u.id,
			type: 'mention',
			actorId: actor.id,
			target: 'post:C',
			text: 'mentioned you',
			url: '/p/C/c'
		});
		expect(await count(env, 'notify_outbox', "user_id = ? AND channel = 'telegram'", u.id)).toBe(0);
	});

	it('marks the connection inactive when the member blocked the bot', async () => {
		const u = await createUser(env, { prefs: QUIET_OFF });
		const { encrypt } = await import('#lib/server/crypto.ts');
		await env.DB.prepare(
			"INSERT INTO connections (id, user_id, kind, target_enc, active) VALUES (?, ?, 'telegram', ?, 1)"
		)
			.bind(`c${u.id}`, u.id, await encrypt('blocked-1', env.DATA_KEY))
			.run();
		const actor = await createUser(env);
		await notify(env, {
			userId: u.id,
			type: 'mention',
			actorId: actor.id,
			target: 'post:D',
			text: 'mentioned you',
			url: '/p/D/d'
		});
		expect(
			(await env.DB.prepare('SELECT active FROM connections WHERE user_id = ?')
				.bind(u.id)
				.first<{ active: number }>())!.active
		).toBe(0);
	});
});

describe('discord', () => {
	const hook = (tail: string) => `https://discord.com/api/webhooks/123456789/${tail}`;
	it('accepts only discord.com webhooks that take a test message', async () => {
		const u = await createUser(env);
		expect(
			(
				await api('PUT', '/me/connections/discord', {
					cookie: u.cookie,
					body: { url: 'https://example.com/api/webhooks/1/abc', consent: true }
				})
			).status
		).toBe(400);
		const broken = await api('PUT', '/me/connections/discord', {
			cookie: u.cookie,
			body: { url: hook('broken_' + 'x'.repeat(30)), consent: true }
		});
		expect((await broken.data()).error.code).toBe('discord_test_failed');
		const ok = await api('PUT', '/me/connections/discord', {
			cookie: u.cookie,
			body: { url: hook('x'.repeat(40)), consent: true }
		});
		expect(ok.status).toBe(200);
		expect(
			await count(
				env,
				'consents',
				"user_id = ? AND type = 'connection_discord' AND action = 'given'",
				u.id
			)
		).toBe(1);
		await api('PUT', '/me/connections/discord', { cookie: u.cookie, body: { url: null } });
		expect(await count(env, 'connections', 'user_id = ?', u.id)).toBe(0);
		expect(
			await count(
				env,
				'consents',
				"user_id = ? AND type = 'connection_discord' AND action = 'withdrawn'",
				u.id
			)
		).toBe(1);
	});
});

describe('scheduled jobs', () => {
	it('accept only a fresh, valid signature', async () => {
		const path = '/api/jobs/notify-flush';
		const good = await signJob('jobs-secret', 'POST', path, '');
		expect((await api('POST', '/jobs/notify-flush', { headers: good })).status).toBe(200);
		const wrongKey = await signJob('nope', 'POST', path, '');
		expect((await api('POST', '/jobs/notify-flush', { headers: wrongKey })).status).toBe(403);
		const stale = await signJob('jobs-secret', 'POST', path, '', Date.now() - 6 * 60_000);
		expect((await api('POST', '/jobs/notify-flush', { headers: stale })).status).toBe(403);
		const otherPath = await signJob('jobs-secret', 'POST', '/api/jobs/ban-sync', '');
		expect((await api('POST', '/jobs/notify-flush', { headers: otherPath })).status).toBe(403);
		expect((await api('POST', '/jobs/notify-flush')).status).toBe(403);
	});

	it('ban-sync writes the ban list to its one KV key', async () => {
		await createUser(env, { status: 'banned' });
		const res = await api('POST', '/jobs/ban-sync', {
			headers: await signJob('jobs-secret', 'POST', '/api/jobs/ban-sync', '')
		});
		expect(res.status).toBe(200);
		const list = JSON.parse((await env.BANS.get('ban_list'))!);
		expect(list.users.length).toBeGreaterThanOrEqual(1);
	});
});
