// Onboarding (build-spec › Onboarding; Key user flow 1; Legal checkpoints 1–5).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seal } from '#lib/server/keys.ts';
import { PENDING_COOKIE, type PendingIdentity } from '#lib/server/auth/oauth.ts';
import { IMPORT_COOKIE } from '#lib/server/onboarding.ts';
import { ageBand, ageFromBirthYm } from '#lib/shared/age.ts';
import { POLICY } from '#lib/shared/policy.ts';
import { createTestEnv, settle, type TestEnv } from '../helpers/env.ts';
import { count, createUser } from '../helpers/fixtures.ts';
import { apiClient, type Call } from '../helpers/api.ts';

let env: TestEnv;
let dispose: () => Promise<void>;
let api: Call;
beforeAll(async () => {
	({ env, dispose } = await createTestEnv());
	api = apiClient(env);
});
afterAll(() => dispose());

let seq = 5000;
const recent = new Date(Date.now() - 30 * 86_400_000).toISOString();

async function pendingCookie(over: Partial<PendingIdentity> = {}) {
	seq += 1;
	const p: PendingIdentity = {
		provider: 'github',
		providerUserId: String(seq),
		handle: `octo${seq}`,
		name: 'Octo Cat',
		email: `octo${seq}@example.com`,
		emailVerified: true,
		token: null,
		next: '/',
		...over
	};
	return {
		p,
		cookie: `${PENDING_COOKIE}=${encodeURIComponent(await seal(env.DATA_KEY, PENDING_COOKIE, p, 30 * 60_000))}`
	};
}

const step1 = (over: Record<string, unknown> = {}) => ({
	birthYm: '1995-04',
	handle: `maker_${++seq}`,
	displayName: 'Asha Maker',
	terms: true,
	privacy: true,
	realDob: true,
	...over
});

/** Session cookie (and import grant, if any) from a step-1 response. */
function cookiesFrom(res: Response) {
	return res.headers
		.getSetCookie()
		.filter((c) => !c.includes('Max-Age=0'))
		.map((c) => c.split(';')[0])
		.join('; ');
}

describe('age from birth month and year', () => {
	it('counts as if born on the last day of the month', () => {
		const now = Date.UTC(2026, 11, 12, 6); // 12 Dec 2026, IST
		expect(ageFromBirthYm({ year: 2012, month: 12 }, now)).toBe(13);
		expect(ageFromBirthYm({ year: 2012, month: 11 }, now)).toBe(14);
		expect(ageFromBirthYm({ year: 2008, month: 12 }, now)).toBe(17);
		expect(ageFromBirthYm({ year: 2008, month: 11 }, now)).toBe(18);
		expect(ageBand(13)).toBe('under14');
		expect(ageBand(17)).toBe('14-17');
		expect(ageBand(18)).toBe('18+');
	});
});

describe('step 1', () => {
	it('refuses without a pending identity', async () => {
		const res = await api('POST', '/onboarding/1', { body: step1() });
		expect(res.status).toBe(401);
		expect((await res.data()).error.code).toBe('pending_expired');
	});

	it('refuses under 14 and stores nothing', async () => {
		const { cookie, p } = await pendingCookie();
		const before = await count(env, 'users');
		const consentsBefore = await count(env, 'consents');
		const year = new Date().getUTCFullYear() - 13;
		const res = await api('POST', '/onboarding/1', {
			cookie,
			body: step1({ birthYm: `${year}-12` })
		});
		expect(res.status).toBe(403);
		expect((await res.data()).error).toEqual({
			code: 'under_14',
			message: 'Cleed is for ages 14+'
		});
		expect(
			res.headers
				.getSetCookie()
				.some((c) => c.startsWith(`${PENDING_COOKIE}=;`) && c.includes('Max-Age=0'))
		).toBe(true);
		expect(await count(env, 'users')).toBe(before);
		expect(await count(env, 'identities', 'provider_user_id = ?', p.providerUserId)).toBe(0);
		expect(await count(env, 'consents')).toBe(consentsBefore);
	});

	it('refuses 14–17 while the teen path is off, storing nothing', async () => {
		const { cookie } = await pendingCookie();
		const before = await count(env, 'users');
		const year = new Date().getUTCFullYear() - 16;
		env.TEEN_SIGNUP_ENABLED = 'false';
		const res = await api('POST', '/onboarding/1', {
			cookie,
			body: step1({ birthYm: `${year}-01` })
		}).finally(() => (env.TEEN_SIGNUP_ENABLED = 'true'));
		expect(res.status).toBe(403);
		expect((await res.data()).error.code).toBe('teen_closed');
		expect(await count(env, 'users')).toBe(before);
	});

	it.each([
		['terms', 'terms_required'],
		['privacy', 'privacy_required'],
		['realDob', 'age_declaration_required']
	])('requires the %s checkbox', async (field, code) => {
		const { cookie } = await pendingCookie();
		const res = await api('POST', '/onboarding/1', { cookie, body: step1({ [field]: false }) });
		expect(res.status).toBe(400);
		expect((await res.data()).error.code).toBe(code);
	});

	it('checks the handle format, reserved words and availability', async () => {
		const { cookie } = await pendingCookie();
		expect(
			(await api('POST', '/onboarding/1', { cookie, body: step1({ handle: 'a-b' }) })).status
		).toBe(400);
		expect(
			(await api('POST', '/onboarding/1', { cookie, body: step1({ handle: 'Admin' }) })).status
		).toBe(409);
		const other = await createUser(env);
		const res = await api('POST', '/onboarding/1', {
			cookie,
			body: step1({ handle: other.handle.toUpperCase() })
		});
		expect(res.status).toBe(409);
		expect((await res.data()).error.code).toBe('handle_taken');
		const check = await (await api('GET', `/handles/check?h=${other.handle}`)).data();
		expect(check).toMatchObject({ available: false, reason: 'taken' });
		expect(await (await api('GET', '/handles/check?h=fresh_handle_1')).data()).toMatchObject({
			available: true
		});
	});

	it('creates user, identity, the 3 consents and a session in one go for adults', async () => {
		const { cookie, p } = await pendingCookie();
		const body = step1();
		const res = await api('POST', '/onboarding/1', { cookie, body });
		expect(res.status).toBe(201);
		expect(await res.data()).toEqual({ next: '/onboarding/2' });
		const user = await env.DB.prepare('SELECT * FROM users WHERE handle = ?')
			.bind(body.handle)
			.first<Record<string, unknown>>();
		expect(user).toMatchObject({
			status: 'onboarding',
			onboarding_step: 2,
			age_band: '18+',
			birth_ym: '1995-04',
			terms_version: POLICY.terms.current,
			is_builder: 0
		});
		expect(
			await count(
				env,
				'identities',
				'user_id = ? AND provider = ? AND provider_user_id = ?',
				user!.id,
				'github',
				p.providerUserId
			)
		).toBe(1);
		const consents = await env.DB.prepare(
			'SELECT type, version, action FROM consents WHERE user_id = ? ORDER BY type'
		)
			.bind(user!.id)
			.all();
		expect(consents.results).toEqual([
			{ type: 'age_declaration', version: '1.0', action: 'given' },
			{ type: 'privacy_core', version: POLICY.privacy_core.current, action: 'given' },
			{ type: 'terms', version: POLICY.terms.current, action: 'given' }
		]);
		expect(await count(env, 'sessions', 'user_id = ?', user!.id)).toBe(1);
		const set = res.headers.getSetCookie();
		expect(
			set.some(
				(c) =>
					c.startsWith('__Host-cleed_session=') &&
					/HttpOnly/.test(c) &&
					/Secure/.test(c) &&
					/SameSite=Lax/.test(c)
			)
		).toBe(true);
		expect(set.some((c) => c.startsWith(`${PENDING_COOKIE}=;`))).toBe(true);
	});
});

/** Signs a new adult up to step 2 and returns their cookie. */
async function signedUp(over: Partial<PendingIdentity> = {}) {
	const { cookie } = await pendingCookie(over);
	const body = step1();
	const res = await api('POST', '/onboarding/1', { cookie, body });
	expect(res.status).toBe(201);
	const user = await env.DB.prepare('SELECT id FROM users WHERE handle = ?')
		.bind(body.handle)
		.first<{ id: string }>();
	return {
		cookie: cookiesFrom(res),
		id: user!.id,
		handle: body.handle,
		setCookies: res.headers.getSetCookie()
	};
}

describe('steps 2–5', () => {
	it('keeps the order and blocks writing until onboarding ends', async () => {
		const u = await signedUp();
		expect(
			(await api('POST', '/onboarding/3', { cookie: u.cookie, body: { skip: true } })).status
		).toBe(409);
		const post = await api('POST', '/posts', {
			cookie: u.cookie,
			body: { type: 'post', flair: 'discussion', body: 'hi', contentAck: true }
		});
		expect(post.status).toBe(403);
	});

	it('step 2 needs 3 interests and a swear-masking choice; optional consents only when ticked', async () => {
		const u = await signedUp();
		const few = await api('POST', '/onboarding/2', {
			cookie: u.cookie,
			body: { interests: ['ai', 'web'], swearMask: true }
		});
		expect((await few.data()).error.code).toBe('interests_min');
		const noMask = await api('POST', '/onboarding/2', {
			cookie: u.cookie,
			body: { interests: ['ai', 'web', 'design'] }
		});
		expect((await noMask.data()).error.code).toBe('swear_mask');
		const ok = await api('POST', '/onboarding/2', {
			cookie: u.cookie,
			body: {
				interests: ['ai', 'web', 'design'],
				swearMask: false,
				theme: 'paper',
				personalisation: true,
				matureContent: false
			}
		});
		expect(ok.status).toBe(200);
		expect(await count(env, 'interests', 'user_id = ?', u.id)).toBe(3);
		expect(
			await count(
				env,
				'consents',
				"user_id = ? AND type = 'personalisation' AND action = 'given'",
				u.id
			)
		).toBe(1);
		expect(await count(env, 'consents', "user_id = ? AND type = 'mature_content'", u.id)).toBe(0);
		const row = await env.DB.prepare('SELECT theme, prefs, onboarding_step FROM users WHERE id = ?')
			.bind(u.id)
			.first<{ theme: string; prefs: string; onboarding_step: number }>();
		expect(row).toMatchObject({ theme: 'paper', onboarding_step: 3 });
		expect(JSON.parse(row!.prefs)).toMatchObject({
			swearMask: false,
			personalise: true,
			showMature: false
		});
	});

	it('skipping steps 3 and 4, then a "Say hi" post, makes the account active', async () => {
		const u = await signedUp();
		await api('POST', '/onboarding/2', { cookie: u.cookie, body: { skip: true } });
		await api('POST', '/onboarding/3', { cookie: u.cookie, body: { skip: true } });
		await api('POST', '/onboarding/4', { cookie: u.cookie, body: { skip: true } });
		const noAck = await api('POST', '/onboarding/5', {
			cookie: u.cookie,
			body: { kind: 'hi', body: 'Hello, I build small tools.' }
		});
		expect(noAck.status).toBe(428);
		const res = await api('POST', '/onboarding/5', {
			cookie: u.cookie,
			body: { kind: 'hi', body: 'Hello, I build small tools.', contentAck: true }
		});
		expect(res.status).toBe(200);
		const out = await res.data();
		expect(out.next).toMatch(/^\/p\/[0-9A-Z]{26}\//);
		expect(out.notifyPrompt).toBe(true);
		await settle(env);
		expect(
			await env.DB.prepare('SELECT status, onboarding_step FROM users WHERE id = ?')
				.bind(u.id)
				.first()
		).toEqual({ status: 'active', onboarding_step: 6 });
		expect(await count(env, 'consents', "user_id = ? AND type = 'content_ack'", u.id)).toBe(1);
		expect(
			(await api('POST', '/onboarding/2', { cookie: u.cookie, body: { skip: true } })).status
		).toBe(409);
	});

	it('step 4 follows active people and joins communities', async () => {
		const u = await signedUp();
		await api('POST', '/onboarding/2', { cookie: u.cookie, body: { skip: true } });
		await api('POST', '/onboarding/3', { cookie: u.cookie, body: { skip: true } });
		const a = await createUser(env, { isBuilder: true });
		const gone = await createUser(env, { status: 'banned' });
		const res = await api('POST', '/onboarding/4', {
			cookie: u.cookie,
			body: { follow: [a.id, gone.id], join: [] }
		});
		expect(res.status).toBe(200);
		expect(await count(env, 'follows', 'follower_id = ?', u.id)).toBe(1);
		// Counters move and the person hears about it, as with Follow anywhere else (4·M7).
		const counts = async (id: string) =>
			(await env.DB.prepare('SELECT follower_count, following_count FROM users WHERE id = ?')
				.bind(id)
				.first<{ follower_count: number; following_count: number }>())!;
		expect((await counts(a.id)).follower_count).toBe(1);
		expect((await counts(u.id)).following_count).toBe(1);
		await settle(env);
		expect(await count(env, 'notifications', "user_id = ? AND type = 'follow'", a.id)).toBe(1);
	});
});

describe('step 3 repo import', () => {
	it('imports only repos from the provider list, unlisted until launched at step 5', async () => {
		// A real OAuth round trip through the stub so the token returns this identity's repos.
		const { oauthCallback, startOAuth } = await import('#lib/server/auth/oauth.ts');
		const { encodeIdentity } = await import('../stub/server.ts');
		const { Jar } = await import('../helpers/fixtures.ts');
		const jar = new Jar();
		const identity = {
			id: String(++seq),
			login: `octo${seq}`,
			email: `octo${seq}@example.com`,
			repos: [
				{
					name: 'weather-cli',
					description: 'Weather in your terminal',
					language: 'Rust',
					pushed_at: recent
				},
				{ name: 'forked', fork: true, pushed_at: recent }
			]
		};
		const start = jar.take(
			await startOAuth(env, new Request('http://localhost:4173/auth/github/start'), 'github')
		);
		const authorize = new URL(start.headers.get('location')!);
		authorize.searchParams.set('as', encodeIdentity(identity));
		const cb = new URL((await fetch(authorize, { redirect: 'manual' })).headers.get('location')!);
		jar.take(
			await oauthCallback(
				env,
				new Request(cb, { headers: { cookie: jar.header() } }),
				'github',
				() => {}
			)
		);
		const body = step1();
		const res = await api('POST', '/onboarding/1', { cookie: jar.header(), body });
		expect(res.status).toBe(201);
		jar.take(res);
		expect(jar.get(IMPORT_COOKIE)).toBeTruthy();
		const user = await env.DB.prepare(
			'SELECT id, is_builder, builder_method FROM users WHERE handle = ?'
		)
			.bind(body.handle)
			.first<{ id: string; is_builder: number; builder_method: string }>();
		expect(user).toMatchObject({ is_builder: 1, builder_method: 'github' });

		await api('POST', '/onboarding/2', { cookie: jar.header(), body: { skip: true } });
		const forked = await api('POST', '/onboarding/3', {
			cookie: jar.header(),
			body: { builds: [{ repo: 'forked', oneLiner: 'x' }], contentAck: true }
		});
		expect((await forked.data()).error.code).toBe('repo');
		const ok = await api('POST', '/onboarding/3', {
			cookie: jar.header(),
			body: { builds: [{ repo: 'weather-cli' }], contentAck: true }
		});
		expect(ok.status).toBe(200);
		const out = await ok.data();
		expect(out.builds).toHaveLength(1);
		const post = await env.DB.prepare(
			'SELECT p.listed, p.status, b.name, b.one_liner, b.links, b.stack FROM posts p JOIN builds b ON b.post_id = p.id WHERE p.id = ?'
		)
			.bind(out.builds[0].id)
			.first<Record<string, unknown>>();
		expect(post).toMatchObject({
			listed: 0,
			status: 'live',
			name: 'weather-cli',
			one_liner: 'Weather in your terminal',
			stack: '["rust"]'
		});
		expect(JSON.parse(post!.links as string).repo).toMatch(/weather-cli$/);

		await api('POST', '/onboarding/4', { cookie: jar.header(), body: { skip: true } });
		const launch = await api('POST', '/onboarding/5', {
			cookie: jar.header(),
			body: { kind: 'launch', postId: out.builds[0].id, body: 'Shipped v1 today.' }
		});
		expect(launch.status).toBe(200);
		await settle(env);
		expect(
			await env.DB.prepare('SELECT listed, body FROM posts WHERE id = ?')
				.bind(out.builds[0].id)
				.first()
		).toEqual({ listed: 1, body: 'Shipped v1 today.' });
	});
});
