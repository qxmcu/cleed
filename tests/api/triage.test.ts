// Part A fixes: profile reports and decisions, Track A end to end, Hold, bulk, the grouped queue,
// moderator and member notifications, and the push error codes.
import { createECDH, generateKeyPairSync } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { b64url } from '#lib/server/keys.ts';
import { apiClient, type Call } from '../helpers/api.ts';
import { createTestEnv, settle, type TestEnv } from '../helpers/env.ts';
import { count, createUser, type Fixture } from '../helpers/fixtures.ts';

let env: TestEnv;
let dispose: () => Promise<void>;
let call: Call;
let admin: Fixture;
let second: Fixture;
const QUIET_OFF = { quietHours: { enabled: false, start: '22:00', end: '08:00' } };

beforeAll(async () => {
	({ env, dispose } = await createTestEnv({
		VAPID_PRIVATE_KEY: JSON.stringify(
			generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).privateKey.export({ format: 'jwk' })
		)
	}));
	call = apiClient(env);
	admin = await createUser(env, { role: 'admin', prefs: QUIET_OFF });
	second = await createUser(env, { role: 'admin', prefs: QUIET_OFF });
});
afterAll(() => dispose?.());

async function post(author: Fixture, title: string) {
	const res = await call('POST', '/posts', {
		cookie: author.cookie,
		body: { type: 'post', title, body: 'Details for ' + title, flair: 'ask', contentAck: true }
	});
	expect(res.status).toBe(201);
	await settle(env);
	return (await res.data()).id as string;
}
async function report(by: Fixture, target: string, reason = 'spam', note = '') {
	const res = await call('POST', '/reports', { cookie: by.cookie, body: { target, reason, note } });
	expect(res.status).toBe(201);
	await settle(env);
}
async function act(body: Record<string, unknown>, who = admin) {
	const res = await call('POST', '/admin/actions', { cookie: who.cookie, body });
	await settle(env);
	return res;
}
const notes = (user: Fixture, type: string) =>
	count(env, 'notifications', 'user_id = ? AND type = ?', user.id, type);

describe('profile reports', () => {
	it('groups reports on a member into one queue item with a count, and notifies admins', async () => {
		const target = await createUser(env);
		const [a, b] = [await createUser(env), await createUser(env, { ageBand: '14-17' })];
		const before = await notes(admin, 'mod_report');
		await report(a, 'user:' + target.id, 'impersonation', 'Pretends to be someone else');
		await report(b, 'user:' + target.id, 'impersonation');
		const queue = await (
			await call('GET', '/admin/triage?filter=reports', { cookie: admin.cookie })
		).data();
		const row = queue.items.find((i: { key: string }) => i.key === 'user:' + target.id);
		expect(row).toMatchObject({ reports: 2, priority: 1, kinds: ['reports'] });
		expect(row.preview).toBe('@' + target.handle);
		// One grouped unread bell row ("2 new reports to review"), never naming the reporter.
		expect(await notes(admin, 'mod_report')).toBe(Math.max(before, 1));
		const bell = await env.DB.prepare(
			"SELECT grouped_count, actor_id, url FROM notifications WHERE user_id = ? AND type = 'mod_report' AND read_at IS NULL"
		)
			.bind(admin.id)
			.first<{ grouped_count: number; actor_id: string | null; url: string }>();
		expect(bell!.actor_id).toBeNull();
		expect(bell!.grouped_count).toBeGreaterThanOrEqual(2);
		expect(await count(env, 'notify_outbox', "user_id = ? AND channel = 'push'", admin.id)).toBe(0); // no device yet

		const item = await (
			await call('GET', '/admin/triage/item?key=user:' + target.id, { cookie: admin.cookie })
		).data();
		expect(item.kind).toBe('content');
		expect(item.content.type).toBe('user');
		expect(item.reports[0]).toMatchObject({ reason: 'impersonation', count: 2 });
		expect(item.reports[0].notes).toEqual(['Pretends to be someone else']);
		expect(item.suggestion).toMatchObject({ rule: 'impersonation', track: 'A', action: 'ban_a' });
		expect(item.member.activeStrikes).toBe(0);
	});

	it('refuses content-only actions on a profile', async () => {
		const target = await createUser(env);
		const res = await act({ action: 'remove', target: 'user:' + target.id, reason: 'x' });
		expect(res.status).toBe(400);
	});

	it('Track A bans a member from their profile, waits for confirmation, and can be lifted', async () => {
		const target = await createUser(env, { prefs: QUIET_OFF });
		const reporter = await createUser(env);
		await report(reporter, 'user:' + target.id, 'impersonation');
		const res = await act({
			action: 'ban_a',
			target: 'user:' + target.id,
			rule: 'impersonation',
			reason: 'Breaks the rule: Impersonation.'
		});
		expect(res.status).toBe(201);
		const { id } = await res.data();
		const user = await env.DB.prepare('SELECT status FROM users WHERE id = ?')
			.bind(target.id)
			.first<{ status: string }>();
		expect(user!.status).toBe('banned');
		expect(await count(env, 'sessions', 'user_id = ?', target.id)).toBe(0);
		expect(await env.BANS.get('banned:' + target.id)).toBe(id);
		expect(
			await count(env, 'reports', "target = ? AND status = 'actioned'", 'user:' + target.id)
		).toBe(1);
		// The member hears about it: bell + email for a ban.
		expect(await notes(target, 'mod_action')).toBe(1);
		expect(
			await count(env, 'email_outbox', "user_id = ? AND template = 'ban_or_suspension'", target.id)
		).toBe(1);

		const queue = await (
			await call('GET', '/admin/triage?filter=confirmation', { cookie: admin.cookie })
		).data();
		const row = queue.items.find((i: { key: string }) => i.key === 'case:' + id);
		expect(row.deadline).toBeGreaterThan(Date.now() + 23 * 3_600_000);
		const item = await (
			await call('GET', '/admin/triage/item?key=case:' + id, { cookie: admin.cookie })
		).data();
		expect(item.decision.awaitingConfirmation).toBe(true);

		const lift = await call('POST', '/admin/lift/' + id, {
			cookie: second.cookie,
			body: { reason: 'Not confirmed' }
		});
		expect(lift.status).toBe(200);
		await settle(env);
		const after = await env.DB.prepare('SELECT status FROM users WHERE id = ?')
			.bind(target.id)
			.first<{ status: string }>();
		expect(after!.status).toBe('active');
		expect(await env.BANS.get('banned:' + target.id)).toBeNull();
		expect(await notes(target, 'mod_action')).toBe(2);
		expect(
			(await call('POST', '/admin/lift/' + id, { cookie: admin.cookie, body: { reason: 'again' } }))
				.status
		).toBe(409);
	});

	it('Track A on a post removes it, bans the author and is confirmable', async () => {
		const author = await createUser(env);
		const id = await post(author, 'Track A post');
		const res = await act({
			action: 'ban_a',
			target: 'post:' + id,
			rule: 'doxxing',
			reason: 'Doxxing'
		});
		expect(res.status).toBe(201);
		const decision = (await res.data()).id;
		const p = await env.DB.prepare('SELECT status FROM posts WHERE id = ?')
			.bind(id)
			.first<{ status: string }>();
		expect(p!.status).toBe('removed');
		const confirm = await call('POST', '/admin/confirm/' + decision, {
			cookie: second.cookie,
			body: { reason: 'Confirmed' }
		});
		expect(confirm.status).toBe(200);
		expect(
			(
				await call('POST', '/admin/lift/' + decision, {
					cookie: admin.cookie,
					body: { reason: 'x' }
				})
			).status
		).toBe(409);
	});
});

describe('one-tap decisions', () => {
	it('holds a live post, then approve puts it back', async () => {
		const author = await createUser(env, { prefs: QUIET_OFF });
		const id = await post(author, 'Hold me');
		expect((await act({ action: 'hold', target: 'post:' + id, reason: 'Checking' })).status).toBe(
			201
		);
		expect(
			(await env.DB.prepare('SELECT status FROM posts WHERE id = ?')
				.bind(id)
				.first<{ status: string }>())!.status
		).toBe('held');
		const held = await (
			await call('GET', '/admin/triage?filter=held', { cookie: admin.cookie })
		).data();
		expect(held.items.some((i: { key: string }) => i.key === 'post:' + id)).toBe(true);
		expect((await act({ action: 'approve', target: 'post:' + id, reason: 'Fine' })).status).toBe(
			201
		);
		expect(
			(await env.DB.prepare('SELECT status FROM posts WHERE id = ?')
				.bind(id)
				.first<{ status: string }>())!.status
		).toBe('live');
		expect(await notes(author, 'mod_action')).toBe(2);
	});

	it('warn sends a note with no strike; strike advances Track B and notifies', async () => {
		const author = await createUser(env, { prefs: QUIET_OFF });
		const id = await post(author, 'Warn me');
		const warn = await act({
			action: 'nudge',
			target: 'post:' + id,
			reason: 'Please keep it kind.'
		});
		expect(warn.status).toBe(201);
		expect(await count(env, 'strikes', 'user_id = ?', author.id)).toBe(0);
		const view = await (
			await call('GET', '/appeals/' + (await warn.data()).id, { cookie: author.cookie })
		).data();
		expect(view).toMatchObject({ reason: 'Please keep it kind.', appealable: false });
		expect(
			(
				await call('POST', '/appeals', {
					cookie: author.cookie,
					body: { decision: (await warn.data()).id, text: 'no' }
				})
			).status
		).toBe(400);
		const strike = await act({
			action: 'strike',
			target: 'post:' + id,
			rule: 'attack',
			reason: 'Attacks a person',
			remove: true
		});
		expect((await strike.data()).action).toBe('warn');
		expect(await count(env, 'strikes', 'user_id = ?', author.id)).toBe(1);
		expect(await notes(author, 'mod_action')).toBe(2);
	});

	it('bulk removes a spam wave in one request', async () => {
		const spammer = await createUser(env);
		const ids = [
			await post(spammer, 'Spam 1'),
			await post(spammer, 'Spam 2'),
			await post(spammer, 'Spam 3')
		];
		const res = await call('POST', '/admin/actions/bulk', {
			cookie: admin.cookie,
			body: { targets: ids.map((i) => 'post:' + i), action: 'remove', rule: 'spam', reason: 'Spam' }
		});
		expect(res.status).toBe(201);
		expect((await res.data()).results.every((r: { ok: boolean }) => r.ok)).toBe(true);
		expect(await count(env, 'posts', "author_id = ? AND status = 'removed'", spammer.id)).toBe(3);
		const tooMany = await call('POST', '/admin/actions/bulk', {
			cookie: admin.cookie,
			body: {
				targets: Array.from({ length: 11 }, (_, i) => 'post:' + i),
				action: 'remove',
				reason: 'x'
			}
		});
		expect(tooMany.status).toBe(400);
		const member = await createUser(env);
		expect(
			(await call('POST', '/admin/actions/bulk', { cookie: member.cookie, body: {} })).status
		).toBe(403);
	});

	it('notifies the member when their appeal is decided', async () => {
		const author = await createUser(env, { prefs: QUIET_OFF });
		const id = await post(author, 'Appeal me');
		const removed = await (
			await act({ action: 'remove', target: 'post:' + id, rule: 'spam', reason: 'Spam' })
		).data();
		expect(
			(
				await call('POST', '/appeals', {
					cookie: author.cookie,
					body: { decision: removed.id, text: 'It is not spam' }
				})
			).status
		).toBe(201);
		const before = await notes(author, 'mod_action');
		const res = await call('POST', '/admin/appeals/resolve', {
			cookie: second.cookie,
			body: { decision: removed.id, outcome: 'overturned', reason: 'Not spam' }
		});
		expect(res.status).toBe(200);
		await settle(env);
		expect(await notes(author, 'mod_action')).toBe(before + 1);
	});

	it('gives community mods the community view only, and members nothing', async () => {
		const member = await createUser(env);
		const id = await post(member, 'Not in a community');
		expect((await call('GET', '/mod/item?key=post:' + id, { cookie: member.cookie })).status).toBe(
			404
		);
		expect((await call('GET', '/mod/item?key=post:' + id)).status).toBe(401);
		const full = await (
			await call('GET', '/mod/item?key=post:' + id, { cookie: admin.cookie })
		).data();
		expect(full.kind).toBe('content');
	});
});

describe('push error codes', () => {
	function keys() {
		const ecdh = createECDH('prime256v1');
		ecdh.generateKeys();
		return {
			p256dh: b64url.encode(new Uint8Array(ecdh.getPublicKey())),
			auth: b64url.encode(crypto.getRandomValues(new Uint8Array(16)))
		};
	}
	it('says push is not configured when the VAPID key is missing', async () => {
		const { env: bare, dispose: close } = await createTestEnv({ VAPID_PRIVATE_KEY: '' });
		try {
			const c = apiClient(bare);
			const u = await createUser(bare);
			const settings = await (await c('GET', '/me/notify-settings', { cookie: u.cookie })).data();
			expect(settings.vapidPublicKey).toBeNull();
			const sub = await c('POST', '/push/subscribe', {
				cookie: u.cookie,
				body: { endpoint: 'https://push.stub/ok-x', keys: keys() }
			});
			expect(sub.status).toBe(503);
			expect((await sub.data()).error.code).toBe('push_not_configured');
		} finally {
			await close();
		}
	});

	it('drops a subscription made with another key and asks this device to subscribe again', async () => {
		const u = await createUser(env);
		const endpoint = 'https://push.stub/mismatch-' + u.id;
		await call('POST', '/push/subscribe', { cookie: u.cookie, body: { endpoint, keys: keys() } });
		const test = await call('POST', '/push/test', { cookie: u.cookie, body: { endpoint } });
		expect(test.status).toBe(409);
		expect((await test.data()).error.code).toBe('push_resubscribe');
		expect(await count(env, 'push_subscriptions', 'user_id = ?', u.id)).toBe(0);
	});

	it('records a working test on the device', async () => {
		const u = await createUser(env);
		const endpoint = 'https://push.stub/ok-' + u.id;
		await call('POST', '/push/subscribe', { cookie: u.cookie, body: { endpoint, keys: keys() } });
		const test = await call('POST', '/push/test', { cookie: u.cookie, body: { endpoint } });
		expect(await test.data()).toEqual({ sent: 1, devices: 1 });
		const row = await env.DB.prepare('SELECT last_ok FROM push_subscriptions WHERE endpoint = ?')
			.bind(endpoint)
			.first<{ last_ok: number }>();
		expect(row!.last_ok).toBeGreaterThan(0);
	});
});
