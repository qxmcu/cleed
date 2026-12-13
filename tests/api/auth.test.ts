// OAuth sign-in, linking, sessions and sign-out (build-spec › Sign in; flows 1 and 3).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
	OAUTH_COOKIE,
	oauthCallback,
	PENDING_COOKIE,
	readPending,
	startOAuth
} from '#lib/server/auth/oauth.ts';
import type { Provider } from '#lib/server/auth/providers.ts';
import { signOutEverywhere } from '#lib/server/auth/signout.ts';
import { loadSession, SESSION_COOKIE } from '#lib/server/auth/session.ts';
import { Db } from '#lib/server/db.ts';
import { keyedHash } from '#lib/server/keys.ts';
import { encodeIdentity, type StubIdentity } from '../stub/server.ts';
import { createTestEnv, settle, waitUntilFor, type TestEnv } from '../helpers/env.ts';
import { count, createUser, Jar } from '../helpers/fixtures.ts';

const ORIGIN = 'http://localhost:4173';
let env: TestEnv;
let dispose: () => Promise<void>;

beforeAll(async () => {
	({ env, dispose } = await createTestEnv());
});
afterAll(() => dispose());

let pidSeq = 1000;
const newPid = () => String(++pidSeq);

/** Runs start → stub provider → callback and returns the callback response and the jar. */
async function runOAuth(
	provider: Provider,
	identity: StubIdentity,
	opts: { jar?: Jar; link?: boolean; query?: string; mutateCallback?: (u: URL) => void } = {}
) {
	const jar = opts.jar ?? new Jar();
	const q = opts.link ? 'link=1' : (opts.query ?? 'next=/p/abc');
	const start = jar.take(
		await startOAuth(
			env,
			new Request(`${ORIGIN}/auth/${provider}/start?${q}`, { headers: { cookie: jar.header() } }),
			provider
		)
	);
	const authorize = new URL(start.headers.get('location')!);
	authorize.searchParams.set('as', encodeIdentity(identity));
	const atProvider = await fetch(authorize, { redirect: 'manual' });
	const cb = new URL(atProvider.headers.get('location')!);
	opts.mutateCallback?.(cb);
	const res = jar.take(
		await oauthCallback(
			env,
			new Request(cb, { headers: { cookie: jar.header() } }),
			provider,
			waitUntilFor(env)
		)
	);
	await settle(env);
	return { start, authorize, res, jar, location: res.headers.get('location') ?? '' };
}

describe('GET /auth/:provider/start', () => {
	it('redirects to the provider with state, PKCE S256 and the right scopes, and seals the state in a cookie', async () => {
		const jar = new Jar();
		const res = jar.take(
			await startOAuth(env, new Request(`${ORIGIN}/auth/github/start`), 'github')
		);
		expect(res.status).toBe(302);
		const loc = new URL(res.headers.get('location')!);
		expect(loc.pathname).toBe('/github.com/login/oauth/authorize');
		expect(loc.searchParams.get('code_challenge_method')).toBe('S256');
		expect(loc.searchParams.get('code_challenge')).toMatch(/^[A-Za-z0-9_-]{43}$/);
		expect(loc.searchParams.get('state')!.length).toBeGreaterThanOrEqual(32);
		expect(loc.searchParams.get('scope')).toBe('read:user user:email');
		expect(loc.searchParams.get('redirect_uri')).toBe(`${ORIGIN}/auth/github/callback`);
		const set = res.headers.getSetCookie().join('\n');
		expect(set).toContain(`${OAUTH_COOKIE}=`);
		expect(set).toMatch(/HttpOnly; Secure; SameSite=Lax/);
		// The cookie is sealed: neither the state nor the verifier is readable.
		expect(jar.get(OAUTH_COOKIE)).not.toContain(loc.searchParams.get('state')!);
	});

	it('starts sign-in with no Turnstile token (ad blockers must not break sign-in)', async () => {
		const res = await startOAuth(env, new Request(`${ORIGIN}/auth/google/start`), 'google');
		expect(res.status).toBe(302);
		expect(new URL(res.headers.get('location')!).hostname).not.toBe('localhost');
		expect(res.headers.get('location')).not.toContain('error=');
	});

	it('still rate-limits sign-in starts per IP', async () => {
		const limited = { ...env, RL_AUTH: { limit: async () => ({ success: false }) } } as typeof env;
		const res = await startOAuth(limited, new Request(`${ORIGIN}/auth/google/start`), 'google');
		expect(res.headers.get('location')).toBe('/signin?error=rate_limited');
	});

	it('uses the scopes from the spec for each provider', async () => {
		const scopes: Record<Provider, string> = {
			github: 'read:user user:email',
			google: 'openid email profile',
			discord: 'identify email',
			gitlab: 'read_user'
		};
		for (const p of Object.keys(scopes) as Provider[]) {
			const res = await startOAuth(env, new Request(`${ORIGIN}/auth/${p}/start`), p);
			expect(new URL(res.headers.get('location')!).searchParams.get('scope')).toBe(scopes[p]);
		}
	});

	it('linking needs a signed-in member', async () => {
		const res = await startOAuth(env, new Request(`${ORIGIN}/auth/google/start?link=1`), 'google');
		expect(res.headers.get('location')).toMatch(/^\/signin\?next=/);
	});
});

describe('GET /auth/:provider/callback for a new person', () => {
	it('writes nothing to D1 and keeps the verified identity in a sealed pending cookie', async () => {
		const before = await Promise.all(
			['users', 'identities', 'sessions', 'consents'].map((t) => count(env, t))
		);
		const { location, jar } = await runOAuth('github', {
			id: newPid(),
			login: 'asha',
			email: 'asha@example.com'
		});
		expect(location).toBe('/onboarding/1');
		const after = await Promise.all(
			['users', 'identities', 'sessions', 'consents'].map((t) => count(env, t))
		);
		expect(after).toEqual(before);
		expect(jar.get(OAUTH_COOKIE)).toBeUndefined();
		const pending = await readPending(
			env,
			new Request(ORIGIN, { headers: { cookie: jar.header() } })
		);
		expect(pending).toMatchObject({
			provider: 'github',
			handle: 'asha',
			email: 'asha@example.com',
			next: '/p/abc'
		});
		expect(pending!.token).toBeTruthy();
		expect(jar.get(PENDING_COOKIE)).not.toContain('asha');
	});

	it('keeps no email when GitHub has no verified primary email', async () => {
		const { location, jar } = await runOAuth('github', {
			id: newPid(),
			email: 'x@example.com',
			verified: false
		});
		expect(location).toBe('/onboarding/1');
		const pending = await readPending(
			env,
			new Request(ORIGIN, { headers: { cookie: jar.header() } })
		);
		expect(pending!.email).toBeNull();
	});

	it('refuses Google and Discord accounts whose email is not verified', async () => {
		for (const p of ['google', 'discord'] as const) {
			const { location, jar } = await runOAuth(p, {
				id: newPid(),
				email: 'u@example.com',
				verified: false
			});
			expect(location).toBe(`/signin?error=unverified&provider=${p}`);
			expect(jar.get(PENDING_COOKIE)).toBeUndefined();
		}
	});

	it('keeps a GitLab email only once GitLab has confirmed it', async () => {
		const { jar } = await runOAuth('gitlab', {
			id: newPid(),
			email: 'g@example.com',
			verified: false
		});
		const pending = await readPending(
			env,
			new Request(ORIGIN, { headers: { cookie: jar.header() } })
		);
		expect(pending!.email).toBeNull();
	});

	it('never merges by email: a matching verified email signs up as a separate account, with a note', async () => {
		await createUser(env, { provider: 'github', email: 'same@example.com' });
		const users = await count(env, 'users');
		const { location, jar } = await runOAuth('google', { id: newPid(), email: 'same@example.com' });
		expect(location).toBe('/onboarding/1');
		const pending = await readPending(
			env,
			new Request(ORIGIN, { headers: { cookie: jar.header() } })
		);
		expect(pending).toMatchObject({ provider: 'google', emailMatch: 'github' });
		// Nothing is written and nothing is linked to the existing account.
		expect(await count(env, 'users')).toBe(users);
	});

	it('refuses an identity on the ban list', async () => {
		const pid = newPid();
		await env.DB.prepare("INSERT INTO ban_fingerprints (hmac, kind) VALUES (?, 'provider')")
			.bind(await keyedHash(env.DATA_KEY, 'ban', `discord:${pid}`))
			.run();
		const { location } = await runOAuth('discord', { id: pid, email: 'b@example.com' });
		expect(location).toBe('/signin?error=banned');
	});

	it('reports a cancelled sign-in', async () => {
		const { location } = await runOAuth('gitlab', { id: newPid(), cancel: true });
		expect(location).toBe('/signin?error=cancelled&provider=gitlab');
	});
});

describe('callback tampering', () => {
	it('rejects a changed state parameter', async () => {
		const { location, jar } = await runOAuth(
			'github',
			{ id: newPid() },
			{
				mutateCallback: (u) => u.searchParams.set('state', 'forged-state-value-forged-state-value')
			}
		);
		expect(location).toBe('/signin?error=state');
		expect(jar.get(PENDING_COOKIE)).toBeUndefined();
	});

	it('rejects a missing or altered state cookie', async () => {
		const jar = new Jar();
		jar.take(await startOAuth(env, new Request(`${ORIGIN}/auth/github/start`), 'github'));
		const sealed = jar.get(OAUTH_COOKIE)!;
		const flipped = sealed.slice(0, -2) + (sealed.endsWith('A') ? 'B' : 'A') + sealed.slice(-1);
		for (const cookie of ['', `${OAUTH_COOKIE}=${flipped}`]) {
			const res = await oauthCallback(
				env,
				new Request(`${ORIGIN}/auth/github/callback?code=x&state=y`, { headers: { cookie } }),
				'github',
				waitUntilFor(env)
			);
			expect(res.headers.get('location')).toBe('/signin?error=state');
		}
	});

	it('rejects a state cookie issued for another provider', async () => {
		const jar = new Jar();
		const start = jar.take(
			await startOAuth(env, new Request(`${ORIGIN}/auth/google/start`), 'google')
		);
		const state = new URL(start.headers.get('location')!).searchParams.get('state')!;
		const res = await oauthCallback(
			env,
			new Request(`${ORIGIN}/auth/github/callback?code=x&state=${state}`, {
				headers: { cookie: jar.header() }
			}),
			'github',
			waitUntilFor(env)
		);
		expect(res.headers.get('location')).toBe('/signin?error=state');
	});

	it('rejects a replayed or invented code (the provider refuses it)', async () => {
		const { location } = await runOAuth(
			'github',
			{ id: newPid() },
			{
				mutateCallback: (u) => u.searchParams.set('code', 'not-a-real-code')
			}
		);
		expect(location).toBe('/signin?error=provider&provider=github');
	});

	it('a pending cookie can not be swapped in as the state cookie', async () => {
		const { jar } = await runOAuth('github', { id: newPid() });
		const pending = jar.get(PENDING_COOKIE)!;
		const res = await oauthCallback(
			env,
			new Request(`${ORIGIN}/auth/github/callback?code=x&state=y`, {
				headers: { cookie: `${OAUTH_COOKIE}=${pending}` }
			}),
			'github',
			waitUntilFor(env)
		);
		expect(res.headers.get('location')).toBe('/signin?error=state');
	});

	it('ignores an absolute or protocol-relative next', async () => {
		for (const next of ['https://evil.example/', '//evil.example/x', '/\\evil.example']) {
			const pid = newPid();
			await createUser(env, { provider: 'github', providerUserId: pid });
			const { location } = await runOAuth(
				'github',
				{ id: pid },
				{
					query: `next=${encodeURIComponent(next)}`
				}
			);
			expect(location).toBe('/');
		}
	});
});

describe('signing in to an existing account', () => {
	it('creates a session (hashed in D1) and emails about a new device once', async () => {
		const pid = newPid();
		const user = await createUser(env, { provider: 'github', providerUserId: pid, session: false });
		const first = await runOAuth('github', { id: pid });
		expect(first.location).toBe('/p/abc');
		const token = first.jar.get(SESSION_COOKIE)!;
		expect(token).toBeTruthy();
		expect(await count(env, 'sessions', 'id = ?', token)).toBe(0);
		const loaded = await loadSession(env, new Db(env.DB), token);
		expect(loaded?.id).toBe(user.id);
		expect(
			await count(env, 'email_outbox', "user_id = ? AND template = 'new_device_sign_in'", user.id)
		).toBe(1);

		// Same browser (device cookie kept), signing in again: no second email.
		const jar = new Jar({ '__Host-cleed_device': first.jar.get('__Host-cleed_device')! });
		await runOAuth('github', { id: pid }, { jar });
		expect(
			await count(env, 'email_outbox', "user_id = ? AND template = 'new_device_sign_in'", user.id)
		).toBe(1);
		expect(await count(env, 'sessions', 'user_id = ?', user.id)).toBe(2);
	});

	it('sends a member who is still onboarding back to their step', async () => {
		const pid = newPid();
		const u = await createUser(env, { providerUserId: pid, status: 'onboarding', session: false });
		await env.DB.prepare('UPDATE users SET onboarding_step = 3 WHERE id = ?').bind(u.id).run();
		const { location } = await runOAuth('github', { id: pid });
		expect(location).toBe('/onboarding/3');
	});

	it('refuses a banned account', async () => {
		const pid = newPid();
		await createUser(env, {
			provider: 'gitlab',
			providerUserId: pid,
			status: 'banned',
			session: false
		});
		const { location, jar } = await runOAuth('gitlab', { id: pid });
		expect(location).toBe('/signin?error=banned');
		expect(jar.get(SESSION_COOKIE)).toBeUndefined();
	});

	it('treats an expired or unknown session token as signed out', async () => {
		expect(await loadSession(env, new Db(env.DB), 'nope')).toBeNull();
		const u = await createUser(env, {});
		expect(await loadSession(env, new Db(env.DB), u.token, Date.now() + 2 * 86_400_000)).toBeNull();
	});
});

describe('linking a second provider (flow 3)', () => {
	it('adds the identity, rings the bell and emails a security notice', async () => {
		const me = await createUser(env, { provider: 'github', email: 'me-link@example.com' });
		const jar = new Jar({ [SESSION_COOKIE]: me.token });
		const { location } = await runOAuth(
			'google',
			{ id: newPid(), email: 'me-google@example.com' },
			{ jar, link: true }
		);
		expect(location).toBe('/settings/sign-in?linked=google');
		expect(await count(env, 'identities', "user_id = ? AND provider = 'google'", me.id)).toBe(1);
		expect(
			await count(env, 'notifications', "user_id = ? AND type = 'provider_linked'", me.id)
		).toBe(1);
		expect(
			await count(env, 'email_outbox', "user_id = ? AND template = 'provider_linked'", me.id)
		).toBe(1);
	});

	it('refuses an ID that already belongs to another Cleed account', async () => {
		const other = await createUser(env, { provider: 'discord', providerUserId: 'owned-by-other' });
		const me = await createUser(env, { provider: 'github' });
		const jar = new Jar({ [SESSION_COOKIE]: me.token });
		const { location } = await runOAuth(
			'discord',
			{ id: 'owned-by-other', email: 'o@example.com' },
			{ jar, link: true }
		);
		expect(location).toBe('/settings/sign-in?error=taken&provider=discord');
		expect(await count(env, 'identities', 'user_id = ?', me.id)).toBe(1);
		expect(await count(env, 'identities', 'user_id = ?', other.id)).toBe(1);
	});

	it('refuses to finish a link started by a different signed-in member', async () => {
		const a = await createUser(env, {});
		const b = await createUser(env, {});
		const jar = new Jar({ [SESSION_COOKIE]: a.token });
		const { location } = await runOAuth(
			'google',
			{ id: newPid(), email: 'z@example.com' },
			{
				jar,
				link: true,
				mutateCallback: () => jar.set(SESSION_COOKIE, b.token)
			}
		);
		expect(location).toBe('/signin?error=state');
		expect(await count(env, 'identities', 'user_id = ?', b.id)).toBe(1);
	});

	it('refuses linking a Google account whose email is unverified', async () => {
		const me = await createUser(env, {});
		const jar = new Jar({ [SESSION_COOKIE]: me.token });
		const { location } = await runOAuth(
			'google',
			{ id: newPid(), email: 'u@example.com', verified: false },
			{ jar, link: true }
		);
		expect(location).toBe('/settings/sign-in?error=unverified&provider=google');
	});
});

describe('POST /auth/signout-all', () => {
	it('deletes every session of the member', async () => {
		const u = await createUser(env, {});
		const now = Date.now();
		await env.DB.prepare(
			'INSERT INTO sessions (id, user_id, last_seen, expires_at) VALUES (?, ?, ?, ?)'
		)
			.bind('other-device', u.id, now, now + 86_400_000)
			.run();
		const res = await signOutEverywhere(
			env,
			new Request(`${ORIGIN}/auth/signout-all`, { method: 'POST', headers: { cookie: u.cookie } })
		);
		expect(res.headers.getSetCookie().join()).toContain(`${SESSION_COOKIE}=; Path=/`);
		expect(await count(env, 'sessions', 'user_id = ?', u.id)).toBe(0);
	});
});
