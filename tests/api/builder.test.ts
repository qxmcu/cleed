// Becoming a Builder (Key user flow 4) from /verify-builder, and the repo re-import on
// Settings › Connections: GitHub/GitLab re-check through OAuth, bio codes checked by the
// Actions job, the personal-site meta tag checked by the safe fetcher.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { oauthCallback, startOAuth } from '#lib/server/auth/oauth.ts';
import { SESSION_COOKIE } from '#lib/server/auth/session.ts';
import { signJob } from '#lib/server/jobs.ts';
import { IMPORT_COOKIE } from '#lib/server/repo-grant.ts';
import { encodeIdentity, type StubIdentity } from '../stub/server.ts';
import { createTestEnv, settle, STUB_ORIGIN, waitUntilFor, type TestEnv } from '../helpers/env.ts';
import { count, createUser, Jar, type Fixture } from '../helpers/fixtures.ts';
import { apiClient, type Call } from '../helpers/api.ts';

const ORIGIN = 'http://localhost:4173';
let env: TestEnv;
let dispose: () => Promise<void>;
let api: Call;
beforeAll(async () => {
	({ env, dispose } = await createTestEnv());
	api = apiClient(env);
});
afterAll(() => dispose());

const builder = (id: string) =>
	env.DB.prepare('SELECT is_builder, builder_method FROM users WHERE id = ?')
		.bind(id)
		.first<{ is_builder: number; builder_method: string | null }>();

async function code(u: Fixture, method: string, url: string) {
	const res = await api('POST', '/me/builder/code', { cookie: u.cookie, body: { method, url } });
	return { status: res.status, data: await res.data() };
}
const check = (u: Fixture, body: Record<string, unknown>) =>
	api('POST', '/me/builder/checks', { cookie: u.cookie, body });

describe('codes and the personal-site check', () => {
	it('gives a stable code per member, method and URL; refuses addresses it doesn’t check', async () => {
		const u = await createUser(env);
		const a = await code(u, 'behance', 'https://www.behance.net/someone');
		expect(a.data.code).toMatch(/^cleed-[2-9A-Z]{4}$/);
		expect((await code(u, 'behance', 'https://www.behance.net/someone')).data.code).toBe(
			a.data.code
		);
		expect((await code(u, 'behance', 'https://evil.example/behance.net/x')).status).toBe(400);
		expect((await code(u, 'site', 'http://me.example')).status).toBe(400);
		expect((await code(u, 'site', 'https://localhost/')).status).toBe(400);
		expect((await code(u, 'nope', 'https://x.example')).status).toBe(400);
	});

	it('site: needs the builder_fetch consent, passes with the meta tag, fails without it', async () => {
		const u = await createUser(env);
		const url = `https://site.example/${u.handle}`;
		const { data } = await code(u, 'site', url);
		expect((await check(u, { method: 'site', url })).status).toBe(428);

		await fetch(`${STUB_ORIGIN}/__site?page=/${u.handle}&code=cleed-0000`, { method: 'POST' });
		const miss = await check(u, { method: 'site', url, consent: true });
		expect(miss.status).toBe(201);
		expect((await miss.data()).check).toMatchObject({ status: 'failed' });
		expect((await builder(u.id))?.is_builder).toBe(0);

		await fetch(`${STUB_ORIGIN}/__site?page=/${u.handle}&code=${data.code}`, { method: 'POST' });
		const hit = await check(u, { method: 'site', url, consent: true });
		expect((await hit.data()).check).toMatchObject({ status: 'passed' });
		expect(await builder(u.id)).toEqual({ is_builder: 1, builder_method: 'site' });
		expect(await count(env, 'consents', "user_id = ? AND type = 'builder_fetch'", u.id)).toBe(2);
		expect((await check(u, { method: 'site', url, consent: true })).status).toBe(409);
	});
});

describe('bio codes through the Actions job', () => {
	const run = async (path: string, body = '') =>
		api('POST', path.replace('/api', ''), {
			headers: await signJob('jobs-secret', 'POST', path, body),
			raw: body || undefined
		});

	it('queues one check, the job finds the code, the member becomes a Builder and is told', async () => {
		const u = await createUser(env);
		const url = 'https://dribbble.com/' + u.handle.replace(/_/g, '-');
		const first = await check(u, { method: 'dribbble', url, consent: true });
		expect(first.status).toBe(201);
		const queued = (await first.data()).check;
		expect(queued.status).toBe('pending');
		expect((await check(u, { method: 'dribbble', url, consent: true })).status).toBe(409);

		expect((await api('POST', '/jobs/builder-checks')).status).toBe(403);
		const list = await (await run('/api/jobs/builder-checks')).data();
		expect(list.checks).toContainEqual({
			id: queued.id,
			method: 'dribbble',
			url,
			code: queued.code
		});

		const res = await run(
			'/api/jobs/builder-checks/results',
			JSON.stringify({ results: [{ id: queued.id, found: true, reachable: true }] })
		);
		expect(await res.data()).toMatchObject({ passed: 1 });
		await settle(env);
		expect(await builder(u.id)).toEqual({ is_builder: 1, builder_method: 'dribbble' });
		expect(await count(env, 'notifications', "user_id = ? AND type = 'builder_status'", u.id)).toBe(
			1
		);
		const status = await (await api('GET', '/builder/status', { cookie: u.cookie })).data();
		expect(status.checks[0]).toMatchObject({ id: queued.id, status: 'passed' });
	});

	it('a miss is recorded as failed with a reason and the member stays a Member', async () => {
		const u = await createUser(env);
		const url = `https://${u.handle.replace(/_/g, '-')}.itch.io`;
		const queued = (await (await check(u, { method: 'itchio', url, consent: true })).data()).check;
		await run(
			'/api/jobs/builder-checks/results',
			JSON.stringify({ results: [{ id: queued.id, found: false, reachable: true }] })
		);
		const row = await env.DB.prepare('SELECT status, detail FROM builder_checks WHERE id = ?')
			.bind(queued.id)
			.first<{ status: string; detail: string }>();
		expect(row?.status).toBe('failed');
		expect(row?.detail).toContain(queued.code);
		expect((await builder(u.id))?.is_builder).toBe(0);
	});
});

describe('GitHub/GitLab re-check and repo re-import', () => {
	async function recheck(
		u: Fixture,
		identity: StubIdentity,
		mode: 'verify' | 'sync' | 'onboarding'
	) {
		const jar = new Jar({ [SESSION_COOKIE]: u.token });
		const start = jar.take(
			await startOAuth(
				env,
				new Request(`${ORIGIN}/auth/github/start?repos=${mode}`, {
					headers: { cookie: jar.header() }
				}),
				'github'
			)
		);
		const authorize = new URL(start.headers.get('location')!);
		authorize.searchParams.set('as', encodeIdentity(identity));
		const atProvider = await fetch(authorize, { redirect: 'manual' });
		const cb = new URL(atProvider.headers.get('location')!);
		const res = jar.take(
			await oauthCallback(
				env,
				new Request(cb, { headers: { cookie: jar.header() } }),
				'github',
				waitUntilFor(env)
			)
		);
		await settle(env);
		return { jar, location: res.headers.get('location') ?? '' };
	}
	const repo = (name: string, over: Record<string, unknown> = {}) => ({
		name,
		description: `${name} does a thing`,
		size: 100,
		pushed_at: new Date().toISOString(),
		language: 'Go',
		...over
	});

	it('needs a session', async () => {
		const res = await startOAuth(
			env,
			new Request(`${ORIGIN}/auth/github/start?repos=verify`),
			'github'
		);
		expect(res.headers.get('location')).toBe('/signin?next=%2Fverify-builder');
	});

	it('onboarding: a returning member at step 3 gets a fresh grant and comes back to step 3', async () => {
		const u = await createUser(env, { status: 'onboarding' });
		await env.DB.prepare('UPDATE users SET onboarding_step = 3 WHERE id = ?').bind(u.id).run();
		const id = String(800000 + Math.floor(Math.random() * 1e5));
		const { jar, location } = await recheck(
			u,
			{ id, login: `gh${id}`, repos: [repo('kiln')] },
			'onboarding'
		);
		expect(location).toBe('/onboarding/3?checked=github&builder=1');
		expect(jar.get(IMPORT_COOKIE)).toBeTruthy();
	});

	it('verify: links the account, passes the check, and hands out an import grant', async () => {
		const u = await createUser(env);
		const id = String(700000 + Math.floor(Math.random() * 1e5));
		const { jar, location } = await recheck(
			u,
			{ id, login: `gh${id}`, repos: [repo('kiln')] },
			'verify'
		);
		expect(location).toBe('/verify-builder?checked=github&builder=1');
		expect(await builder(u.id)).toEqual({ is_builder: 1, builder_method: 'github' });
		expect(await count(env, 'identities', 'user_id = ? AND provider_user_id = ?', u.id, id)).toBe(
			1
		);
		expect(jar.get(IMPORT_COOKIE)).toBeTruthy();
	});

	it('a GitHub account that is another Cleed account is refused', async () => {
		const a = await createUser(env);
		const b = await createUser(env);
		const id = String(800000 + Math.floor(Math.random() * 1e5));
		await recheck(a, { id, login: `gh${id}`, repos: [] }, 'verify');
		const { location } = await recheck(b, { id, login: `gh${id}`, repos: [] }, 'verify');
		expect(location).toBe('/verify-builder?error=taken&provider=github');
	});

	it('sync: lists repos with the imported ones marked, imports new ones, refuses repeats', async () => {
		const u = await createUser(env, { isBuilder: true });
		const id = String(900000 + Math.floor(Math.random() * 1e5));
		const ident = {
			id,
			login: `gh${id}`,
			repos: [repo('anvil'), repo('forge'), repo('fork', { fork: true })]
		};
		expect((await api('GET', '/me/repos', { cookie: u.cookie })).status).toBe(410);
		const { jar, location } = await recheck(u, ident, 'sync');
		expect(location).toBe('/settings/connections?checked=github&builder=1');
		const cookie = `${u.cookie}; ${IMPORT_COOKIE}=${encodeURIComponent(jar.get(IMPORT_COOKIE)!)}`;
		const list = await (await api('GET', '/me/repos', { cookie })).data();
		expect(list.repos.map((r: { name: string }) => r.name)).toEqual(['anvil', 'forge']);
		expect(list.repos.every((r: { imported: boolean }) => !r.imported)).toBe(true);

		const imp = await api('POST', '/me/repos/import', {
			cookie,
			body: { builds: [{ repo: 'anvil' }], contentAck: true }
		});
		expect(imp.status).toBe(201);
		const again = await (await api('GET', '/me/repos', { cookie })).data();
		expect(again.repos.find((r: { name: string }) => r.name === 'anvil').imported).toBe(true);
		const dup = await api('POST', '/me/repos/import', {
			cookie,
			body: { builds: [{ repo: 'anvil' }] }
		});
		expect(dup.status).toBe(409);
	});
});
