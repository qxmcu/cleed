// Career profile (build-spec › Career profile) and profile edits: per-entry visibility, toggles,
// header picks, skills cap, LinkedIn import, organisation suggestions, linked builds and
// work-email verification.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestEnv, settle, type TestEnv } from '../helpers/env.ts';
import { count, createUser, type Fixture } from '../helpers/fixtures.ts';
import { apiClient, type Call } from '../helpers/api.ts';

let env: TestEnv;
let dispose: () => Promise<void>;
let api: Call;
beforeAll(async () => {
	({ env, dispose } = await createTestEnv());
	api = apiClient(env);
});
afterAll(() => dispose());

const job = (over: Record<string, unknown> = {}) => ({
	kind: 'experience',
	title: 'Frontend intern',
	organisation: 'Zoho',
	start: '2026-06',
	current: true,
	details: { employmentType: 'internship', locationType: 'hybrid' },
	...over
});

async function add(u: Fixture, body: unknown) {
	return api('POST', '/me/career', { cookie: u.cookie, body });
}
async function careerOf(u: Fixture, viewer?: Fixture) {
	const res = await api(
		'GET',
		`/users/${u.handle}/career`,
		viewer ? { cookie: viewer.cookie } : {}
	);
	return (await res.data()) as {
		entries: {
			id: string;
			title: string;
			kind: string;
			verifiedDomain: string | null;
			usedInBuilds?: number;
			builds: unknown[];
		}[];
		hidden: boolean;
	};
}

describe('entries', () => {
	it('validates required fields and dates per section', async () => {
		const u = await createUser(env);
		expect((await add(u, job())).status).toBe(201);
		const noOrg = await add(u, job({ organisation: '' }));
		expect((await noOrg.data()).error.code).toBe('organisation');
		// Self-employed work may have no organisation.
		expect(
			(await add(u, job({ organisation: '', details: { employmentType: 'self_employed' } }))).status
		).toBe(201);
		const back = await add(u, job({ current: false, start: '2026-06', end: '2025-01' }));
		expect((await back.data()).error.code).toBe('dates');
		expect((await add(u, { kind: 'education', title: '' })).status).toBe(400);
		expect(
			(
				await add(u, {
					kind: 'education',
					title: 'B.Tech',
					organisation: 'CET Trivandrum',
					start: '2023-01'
				})
			).status
		).toBe(201);
		const cert = await add(u, {
			kind: 'certification',
			title: 'AWS',
			organisation: 'Amazon',
			details: { credentialUrl: 'http://x.example' }
		});
		expect((await cert.data()).error.code).toBe('url');
	});

	it('per-entry visibility: Public, Members only, Only me', async () => {
		const u = await createUser(env);
		await add(u, job({ title: 'Public role' }));
		await add(u, job({ title: 'Members role', visibility: 'members' }));
		await add(u, job({ title: 'Private role', visibility: 'only_me' }));
		const titles = async (viewer?: Fixture) =>
			(await careerOf(u, viewer)).entries.map((e) => e.title).sort();
		expect(await titles()).toEqual(['Public role']);
		expect(await titles(await createUser(env))).toEqual(['Members role', 'Public role']);
		expect(await titles(u)).toEqual(['Members role', 'Private role', 'Public role']);
	});

	it('teen entries default to Members only', async () => {
		const teen = await createUser(env, { ageBand: '14-17' });
		await add(teen, {
			kind: 'education',
			title: 'Class XII',
			organisation: 'KV Pattom',
			start: '2024-06',
			current: true
		});
		expect((await careerOf(teen)).entries).toHaveLength(0);
		expect((await careerOf(teen, await createUser(env))).entries).toHaveLength(1);
	});

	it('master and per-section toggles hide sections from others only', async () => {
		const u = await createUser(env);
		await add(u, job());
		await add(u, { kind: 'language', title: 'Malayalam', details: { proficiency: 'native' } });
		await api('PUT', '/me/career/settings', {
			cookie: u.cookie,
			body: { hiddenSections: ['language'] }
		});
		expect((await careerOf(u)).entries.map((e) => e.kind)).toEqual(['experience']);
		await api('PUT', '/me/career/settings', { cookie: u.cookie, body: { show: false } });
		expect(await careerOf(u)).toMatchObject({ entries: [], hidden: true });
		expect((await careerOf(u, u)).entries).toHaveLength(2);
	});

	it('header picks: one current job and one current school', async () => {
		const u = await createUser(env);
		const a = (await (await add(u, job())).data()).id;
		const old = (
			await (
				await add(u, job({ title: 'Old', current: false, start: '2024-01', end: '2024-06' }))
			).data()
		).id;
		const r = await api('PUT', '/me/career/settings', {
			cookie: u.cookie,
			body: { headerExperience: old }
		});
		expect((await r.data()).error.code).toBe('not_current');
		await api('PUT', '/me/career/settings', { cookie: u.cookie, body: { headerExperience: a } });
		const n = await env.DB.prepare(
			'SELECT COUNT(*) AS n FROM career_entries WHERE user_id = ? AND show_in_header = 1'
		)
			.bind(u.id)
			.first<{ n: number }>();
		expect(n?.n).toBe(1);
	});

	it('reorders, edits and deletes only your own entries', async () => {
		const u = await createUser(env);
		const other = await createUser(env);
		const a = (await (await add(u, job({ title: 'A' }))).data()).id;
		const b = (await (await add(u, job({ title: 'B' }))).data()).id;
		expect(
			(
				await api('PUT', '/me/career/order', {
					cookie: u.cookie,
					body: { kind: 'experience', ids: [b, a] }
				})
			).status
		).toBe(200);
		expect((await careerOf(u)).entries.map((e) => e.title)).toEqual(['B', 'A']);
		expect(
			(await api('PATCH', `/me/career/${a}`, { cookie: other.cookie, body: job() })).status
		).toBe(404);
		expect(
			(await api('PATCH', `/me/career/${a}`, { cookie: u.cookie, body: job({ title: 'A2' }) }))
				.status
		).toBe(200);
		expect((await api('DELETE', `/me/career/${b}`, { cookie: other.cookie })).status).toBe(404);
		expect((await api('DELETE', `/me/career/${b}`, { cookie: u.cookie })).status).toBe(200);
		expect((await careerOf(u)).entries.map((e) => e.title)).toEqual(['A2']);
	});
});

describe('skills', () => {
	it('up to 5; the server rejects a sixth; counts builds that use each', async () => {
		const u = await createUser(env, { isBuilder: true });
		for (const s of ['Svelte', 'Rust', 'Figma', 'Go', 'SQL'])
			expect(
				(await add(u, { kind: 'skill', title: s, details: { level: 'comfortable' } })).status
			).toBe(201);
		const sixth = await add(u, { kind: 'skill', title: 'Python' });
		expect(sixth.status).toBe(409);
		expect(await sixth.data()).toMatchObject({
			error: { code: 'max_skills', message: 'You can add up to 5 skills' }
		});
		await api('POST', '/posts', {
			cookie: u.cookie,
			body: {
				type: 'build',
				flair: 'show_and_tell',
				body: 'x',
				contentAck: true,
				build: {
					name: 'Tool',
					oneLiner: 'Does it',
					status: 'wip',
					links: {},
					stack: ['svelte', 'sql']
				}
			}
		});
		await settle(env);
		const skills = (await careerOf(u)).entries.filter((e) => e.kind === 'skill');
		expect(Object.fromEntries(skills.map((s) => [s.title, s.usedInBuilds]))).toMatchObject({
			Svelte: 1,
			SQL: 1,
			Rust: 0
		});
	});
});

describe('linked builds', () => {
	it('only your own builds; deleting the build removes the chip', async () => {
		const u = await createUser(env, { isBuilder: true });
		const other = await createUser(env, { isBuilder: true });
		const post = async (who: Fixture) => {
			const r = await api('POST', '/posts', {
				cookie: who.cookie,
				body: {
					type: 'build',
					flair: 'show_and_tell',
					body: `b ${who.id}`,
					contentAck: true,
					build: { name: 'B', oneLiner: 'o', status: 'wip', links: {}, stack: [] }
				}
			});
			await settle(env);
			return (await r.data()).id as string;
		};
		const mine = await post(u);
		const theirs = await post(other);
		expect((await (await add(u, job({ builds: [theirs] }))).data()).error.code).toBe('builds');
		await add(u, job({ builds: [mine] }));
		expect((await careerOf(u)).entries[0]!.builds).toHaveLength(1);
		await api('DELETE', `/posts/${mine}`, { cookie: u.cookie });
		expect((await careerOf(u)).entries[0]!.builds).toHaveLength(0);
	});
});

describe('LinkedIn import', () => {
	it('saves chosen entries, skips repeats on re-import, records the consent', async () => {
		const u = await createUser(env);
		const entries = [
			{ ...job(), importHash: 'a'.repeat(16) },
			{ kind: 'skill', title: 'Svelte', importHash: 'b'.repeat(16) },
			{ kind: 'experience', title: '', importHash: 'c'.repeat(16) }
		];
		const first = await api('POST', '/me/career/import', { cookie: u.cookie, body: { entries } });
		expect(await first.data()).toEqual({ saved: 2, skipped: 0, invalid: 1 });
		const again = await api('POST', '/me/career/import', { cookie: u.cookie, body: { entries } });
		expect(await again.data()).toEqual({ saved: 0, skipped: 2, invalid: 1 });
		expect(await count(env, 'consents', "user_id = ? AND type = 'career_import'", u.id)).toBe(1);
		expect(
			await count(env, 'career_entries', "user_id = ? AND source = 'linkedin_import'", u.id)
		).toBe(2);
		const big = await api('POST', '/me/career/import', {
			cookie: u.cookie,
			body: { entries: Array.from({ length: 301 }, () => job()) }
		});
		expect(big.status).toBe(400);
	});
});

describe('organisation suggestions', () => {
	it('suggests names from public entries by prefix', async () => {
		const u = await createUser(env);
		await add(u, job({ organisation: 'Zerodha' }));
		await add(u, job({ organisation: 'Zeta Secret', visibility: 'only_me' }));
		const res = await (await api('GET', '/suggest/organisations?q=ze')).data();
		expect(res.items).toContain('Zerodha');
		expect(res.items).not.toContain('Zeta Secret');
	});
});

describe('work-email verification', () => {
	it('refuses free email, sends a code, stores only domain + hash, expires after 12 months', async () => {
		const u = await createUser(env);
		const id = (await (await add(u, job({ organisation: 'Zoho' }))).data()).id;
		const free = await api('POST', `/me/career/${id}/verify`, {
			cookie: u.cookie,
			body: { email: 'me@gmail.com' }
		});
		expect((await free.data()).error.code).toBe('free_email');
		const start = await api('POST', `/me/career/${id}/verify`, {
			cookie: u.cookie,
			body: { email: 'asha@zoho.com' }
		});
		expect(await start.data()).toMatchObject({ domain: 'zoho.com' });
		const mail = await env.DB.prepare(
			"SELECT body FROM email_outbox WHERE user_id = ? AND template = 'work_email_code'"
		)
			.bind(u.id)
			.first<{ body: string }>();
		const code = /\b(\d{6})\b/.exec(mail!.body)![1]!;
		const wrong = await api('POST', `/me/career/${id}/verify/confirm`, {
			cookie: u.cookie,
			body: { code: code === '000000' ? '111111' : '000000' }
		});
		expect((await wrong.data()).error.code).toBe('code');
		const ok = await api('POST', `/me/career/${id}/verify/confirm`, {
			cookie: u.cookie,
			body: { code }
		});
		expect(await ok.data()).toEqual({ verifiedDomain: 'zoho.com' });
		const row = await env.DB.prepare(
			'SELECT verified_domain, email_hash FROM career_entries WHERE id = ?'
		)
			.bind(id)
			.first<{ verified_domain: string; email_hash: string }>();
		expect(row?.verified_domain).toBe('zoho.com');
		expect(row?.email_hash).not.toContain('asha');
		expect((await careerOf(u)).entries[0]!.verifiedDomain).toBe('zoho.com');
		await env.DB.prepare('UPDATE career_entries SET verified_at = ? WHERE id = ?')
			.bind(Date.now() - 366 * 86_400_000, id)
			.run();
		expect((await careerOf(u)).entries[0]!.verifiedDomain).toBeNull();
	});

	it('caps codes at 3 a day per member', async () => {
		const u = await createUser(env);
		const id = (await (await add(u, job({ organisation: 'Zoho' }))).data()).id;
		const ask = () =>
			api('POST', `/me/career/${id}/verify`, { cookie: u.cookie, body: { email: 'a@zoho.com' } });
		for (let i = 0; i < 3; i++) expect((await ask()).status).toBe(200);
		const fourth = await ask();
		expect(fourth.status).toBe(429);
		expect((await fourth.data()).error.code).toBe('code_limit');
	});

	it('only a current job can be verified', async () => {
		const u = await createUser(env);
		const id = (await (await add(u, job({ current: false, end: '2026-08' }))).data()).id;
		const r = await api('POST', `/me/career/${id}/verify`, {
			cookie: u.cookie,
			body: { email: 'a@zoho.com' }
		});
		expect((await r.data()).error.code).toBe('not_current');
	});
});

describe('profile edits', () => {
	it('handle changes once per 30 days and the old handle redirects', async () => {
		const u = await createUser(env);
		const fresh = `n${u.id.slice(-8).toLowerCase()}`;
		const r = await api('PATCH', '/me/profile', { cookie: u.cookie, body: { handle: fresh } });
		expect(r.status).toBe(200);
		const again = await api('PATCH', '/me/profile', {
			cookie: u.cookie,
			body: { handle: `${fresh}x` }
		});
		expect((await again.data()).error.code).toBe('handle_cooldown');
		const old = await env.DB.prepare('SELECT user_id FROM handle_history WHERE old_handle = ?')
			.bind(u.handle)
			.first<{ user_id: string }>();
		expect(old?.user_id).toBe(u.id);
		// Someone else can't take the old handle for 30 days.
		const other = await createUser(env);
		const take = await api('PATCH', '/me/profile', {
			cookie: other.cookie,
			body: { handle: u.handle }
		});
		expect((await take.data()).error.code).toBe('handle_taken');
	});

	it('links are https and at most 8; accent and motif come from the lists', async () => {
		const u = await createUser(env);
		const bad = await api('PATCH', '/me/profile', {
			cookie: u.cookie,
			body: { links: [{ kind: 'github', url: 'http://github.com/x' }] }
		});
		expect((await bad.data()).error.code).toBe('links');
		expect(
			(
				await api('PATCH', '/me/profile', {
					cookie: u.cookie,
					body: { accent: 'olive', motif: 'wave', hiddenBlocks: ['stack'] }
				})
			).status
		).toBe(200);
		expect(
			(await api('PATCH', '/me/profile', { cookie: u.cookie, body: { accent: 'pink' } })).status
		).toBe(400);
	});

	it('a career entry can be reported as a fake role', async () => {
		const u = await createUser(env);
		const id = (await (await add(u, job())).data()).id;
		const reporter = await createUser(env);
		const r = await api('POST', '/reports', {
			cookie: reporter.cookie,
			body: { target: `career:${id}`, reason: 'fake_role', note: '' }
		});
		expect(r.status).toBe(201);
	});
});
