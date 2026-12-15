// Admin protection without Zero Trust (src/lib/server/auth/admin-fresh.ts): the admin role check
// stays, /api/admin/* also needs an OAuth sign-in within 24 hours (pages redirect to
// /reauth/admin), re-confirming a linked provider comes back to the admin page, and every admin
// session start sends the founder a push and Telegram alert with time and device, no IP.
import { createECDH, generateKeyPairSync } from 'node:crypto';
import { b64url } from '#lib/server/keys.ts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { encrypt } from '#lib/server/crypto.ts';
import { oauthCallback, startOAuth } from '#lib/server/auth/oauth.ts';
import {
	ADMIN_FRESH_MS,
	adminFresh,
	adminNext,
	adminReauthUrl,
	alertTime
} from '#lib/server/auth/admin-fresh.ts';
import { encodeIdentity, type StubIdentity } from '../stub/server.ts';
import { apiClient, type Call } from '../helpers/api.ts';
import { createTestEnv, settle, STUB_ORIGIN, waitUntilFor, type TestEnv } from '../helpers/env.ts';
import { createUser, Jar, type Fixture } from '../helpers/fixtures.ts';

const ORIGIN = 'http://localhost:4173';
const vapid = JSON.stringify(
	generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).privateKey.export({ format: 'jwk' })
);
const HOUR = 3_600_000;
let env: TestEnv;
let dispose: () => Promise<void>;
let call: Call;
let founder: Fixture;

beforeAll(async () => {
	({ env, dispose } = await createTestEnv({ VAPID_PRIVATE_KEY: vapid }));
	call = apiClient(env);
	founder = await createUser(env, { role: 'admin', providerUserId: '900001' });
	await env.DB.prepare('UPDATE users SET is_founder = 0 WHERE is_founder = 1 AND id != ?')
		.bind(founder.id)
		.run()
		.catch(() => undefined);
	await env.DB.prepare('UPDATE users SET is_founder = 1 WHERE id = ?').bind(founder.id).run();
	// The founder's phone (push) and Telegram, both on the stub server.
	await env.DB.prepare(
		"INSERT INTO connections (id, user_id, kind, target_enc, active) VALUES (?, ?, 'telegram', ?, 1)"
	)
		.bind(`c${founder.id}`, founder.id, await encrypt('founder-chat', env.DATA_KEY))
		.run();
	const sub = await call('POST', '/push/subscribe', {
		cookie: founder.cookie,
		body: { endpoint: `https://push.stub/ok-${founder.id}`, keys: pushKeys() }
	});
	expect(sub.status).toBeLessThan(300);
});
afterAll(() => dispose());

function pushKeys() {
	const ecdh = createECDH('prime256v1');
	ecdh.generateKeys();
	return {
		p256dh: b64url.encode(new Uint8Array(ecdh.getPublicKey())),
		auth: b64url.encode(crypto.getRandomValues(new Uint8Array(16)))
	};
}

/** Moves the member's sessions' sign-in time back. */
async function signedInAgo(u: Fixture, ms: number, reauthAgo: number | null = null) {
	await env.DB.prepare('UPDATE sessions SET created_at = ?, reauth_at = ? WHERE user_id = ?')
		.bind(Date.now() - ms, reauthAgo === null ? null : Date.now() - reauthAgo, u.id)
		.run();
}

/** Calls the founder's alerts made to the stub Telegram and push services since `since`. */
async function alertsFor(since: number) {
	const log = (await (await fetch(`${STUB_ORIGIN}/__log?since=${since}`)).json()) as {
		kind: string;
		path: string;
		body: string;
	}[];
	const telegram = log
		.filter((l) => l.kind === 'api.telegram.org')
		.map(
			(l) =>
				JSON.parse(Buffer.from(l.body, 'base64').toString('utf8')) as {
					chat_id: string;
					text: string;
				}
		)
		.filter((m) => m.chat_id === 'founder-chat' && m.text.includes('Admin'));
	const push = log.filter((l) => l.kind === 'push.stub' && l.path.includes(founder.id));
	return { telegram, push };
}

describe('freshness rules', () => {
	it('counts the later of sign-in and re-confirm, for 24 hours', () => {
		const now = Date.now();
		expect(adminFresh({ signedInAt: now - HOUR, reauthAt: null }, now)).toBe(true);
		expect(adminFresh({ signedInAt: now - ADMIN_FRESH_MS - 1, reauthAt: null }, now)).toBe(false);
		expect(adminFresh({ signedInAt: now - 30 * 24 * HOUR, reauthAt: now - HOUR }, now)).toBe(true);
		expect(adminFresh({ signedInAt: 0, reauthAt: null }, now)).toBe(false);
	});

	it('only ever returns to an admin page', () => {
		expect(adminNext('/admin/queue?x=1')).toBe('/admin/queue?x=1');
		expect(adminNext('/settings')).toBe('/admin');
		expect(adminNext('//evil.example/admin')).toBe('/admin');
		expect(adminNext('/administrator')).toBe('/admin');
		expect(adminReauthUrl('/admin/users')).toBe('/reauth/admin?next=%2Fadmin%2Fusers');
	});

	it('writes alert times in IST with UTC in brackets', () => {
		expect(alertTime(Date.parse('2026-12-15T07:35:00Z'))).toBe(
			'15 Dec 2026, 13:05 IST (07:35 UTC)'
		);
	});
});

describe('/api/admin/*', () => {
	it('works for an admin signed in within 24 hours', async () => {
		const admin = await createUser(env, { role: 'admin' });
		const res = await call('GET', '/admin/metrics', { cookie: admin.cookie });
		expect(res.status).toBe(200);
	});

	it('answers 401 reauth_required after 24 hours, until a provider is re-confirmed', async () => {
		const admin = await createUser(env, { role: 'admin' });
		await signedInAgo(admin, 25 * HOUR);
		const stale = await call('GET', '/admin/metrics', { cookie: admin.cookie });
		expect(stale.status).toBe(401);
		expect((await stale.data()).error.code).toBe('reauth_required');
		await signedInAgo(admin, 25 * HOUR, HOUR);
		expect((await call('GET', '/admin/metrics', { cookie: admin.cookie })).status).toBe(200);
	});

	it('still refuses members, whatever their sign-in time', async () => {
		const member = await createUser(env);
		expect((await call('GET', '/admin/metrics', { cookie: member.cookie })).status).toBe(403);
	});
});

async function oauth(
	identity: StubIdentity,
	query: string,
	jar: Jar
): Promise<{ location: string; status: number }> {
	const start = jar.take(
		await startOAuth(
			env,
			new Request(`${ORIGIN}/auth/github/start?${query}`, { headers: { cookie: jar.header() } }),
			'github'
		)
	);
	const startLocation = start.headers.get('location')!;
	if (!startLocation.startsWith('http')) return { location: startLocation, status: start.status };
	const authorize = new URL(startLocation);
	authorize.searchParams.set('as', encodeIdentity(identity));
	const atProvider = await fetch(authorize, { redirect: 'manual' });
	const cb = new URL(atProvider.headers.get('location')!);
	const res = jar.take(
		await oauthCallback(
			env,
			new Request(cb, {
				headers: {
					cookie: jar.header(),
					'user-agent':
						'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36'
				}
			}),
			'github',
			waitUntilFor(env)
		)
	);
	await settle(env);
	return { location: res.headers.get('location') ?? '', status: res.status };
}

describe('re-sign-in and alerts', () => {
	it('re-confirming a linked provider comes back to the admin page and alerts the founder', async () => {
		const admin = await createUser(env, { role: 'admin', providerUserId: '900002' });
		await signedInAgo(admin, 25 * HOUR);
		const jar = new Jar();
		jar.set('__Host-cleed_session', admin.token);
		const since = Date.now();
		const out = await oauth(
			{ id: '900002', login: admin.handle, email: 'co@example.com', verified: true },
			'reauth=admin&next=%2Fadmin%2Fqueue',
			jar
		);
		expect(out.location).toBe('/admin/queue');
		expect((await call('GET', '/admin/metrics', { cookie: admin.cookie })).status).toBe(200);
		const alerts = await alertsFor(since);
		expect(alerts.push.length).toBe(1);
		expect(alerts.telegram.length).toBe(1);
		const text = alerts.telegram[0]!.text;
		expect(text).toContain(`@${admin.handle}`);
		expect(text).toContain('Chrome on Android');
		expect(text).toMatch(/IST \(\d\d:\d\d UTC\)/);
		expect(text).not.toMatch(/\d+\.\d+\.\d+\.\d+/);
	});

	it('a provider that is not linked to the account does not count', async () => {
		const admin = await createUser(env, { role: 'admin', providerUserId: '900003' });
		await signedInAgo(admin, 25 * HOUR);
		const jar = new Jar();
		jar.set('__Host-cleed_session', admin.token);
		const out = await oauth(
			{ id: '900004', login: 'x', email: 'x@example.com', verified: true },
			'reauth=admin&next=%2Fadmin',
			jar
		);
		expect(out.location).toBe('/reauth/admin?next=%2Fadmin&reauth=mismatch');
		expect((await call('GET', '/admin/metrics', { cookie: admin.cookie })).status).toBe(401);
	});

	it('an admin signing in alerts the founder; a member signing in does not', async () => {
		const admin = await createUser(env, { role: 'admin', providerUserId: '900005' });
		const since = Date.now();
		const out = await oauth(
			{ id: '900005', login: admin.handle, email: 'a@example.com', verified: true },
			'next=%2Fadmin',
			new Jar()
		);
		expect(out.location).toBe('/admin');
		expect((await alertsFor(since)).telegram.length).toBe(1);
		const member = await createUser(env, { providerUserId: '900006' });
		const later = Date.now();
		await oauth(
			{ id: '900006', login: member.handle, email: 'm@example.com', verified: true },
			'next=%2F',
			new Jar()
		);
		expect((await alertsFor(later)).telegram.length).toBe(0);
	});

	it('admin re-sign-in needs a signed-in session', async () => {
		const out = await oauth({ id: '900007' }, 'reauth=admin&next=%2Fadmin', new Jar());
		expect(out.location).toBe('/signin?next=%2Fadmin');
	});
});
