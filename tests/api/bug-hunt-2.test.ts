// Bug hunt 14 Dec 2026, batch 2: sign-in, onboarding, settings and account (section 4).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { apiClient, type Call } from '../helpers/api.ts';
import { createTestEnv, settle, type TestEnv } from '../helpers/env.ts';
import { createUser } from '../helpers/fixtures.ts';
import { promoteAdults } from '#lib/server/account.ts';
import { notifyMentions } from '#lib/server/content/posts.ts';
import { hasMutedWord } from '#lib/server/content/privacy.ts';
import { ulid } from '#lib/shared/ulid.ts';

let env: TestEnv;
let dispose: () => Promise<void>;
let api: Call;

beforeAll(async () => {
	({ env, dispose } = await createTestEnv());
	api = apiClient(env);
});
afterAll(async () => {
	await settle(env);
	await dispose();
});

const prefsOf = async (id: string) =>
	JSON.parse(
		(await env.DB.prepare('SELECT prefs FROM users WHERE id = ?')
			.bind(id)
			.first<{ prefs: string }>())!.prefs
	) as Record<string, unknown>;

describe('prefs changes never undo each other (4·M1)', () => {
	it('two toggles saved at once both stick, and other prefs stay', async () => {
		const u = await createUser(env);
		await env.DB.prepare(
			`UPDATE users SET prefs = json_set(prefs, '$.dm.readReceipts', json('false')) WHERE id = ?`
		)
			.bind(u.id)
			.run();
		await Promise.all([
			api('PATCH', '/me/prefs', { cookie: u.cookie, body: { gifsOnTap: true } }),
			api('PUT', '/me/notify-settings', {
				cookie: u.cookie,
				body: { notify: { reply: { push: false } } }
			}),
			api('PATCH', '/me/prefs', { cookie: u.cookie, body: { reduceMotion: true } })
		]);
		const p = await prefsOf(u.id);
		expect(p.gifsOnTap).toBe(true);
		expect(p.reduceMotion).toBe(true);
		expect((p.notify as Record<string, Record<string, boolean>>).reply!.push).toBe(false);
		expect((p.dm as Record<string, boolean>).readReceipts).toBe(false);
	});

	it('adults can turn swear masking off; teens can’t (4·M5)', async () => {
		const adult = await createUser(env);
		expect(
			(await api('PATCH', '/me/prefs', { cookie: adult.cookie, body: { swearMask: false } })).status
		).toBe(200);
		const teen = await createUser(env, { ageBand: '14-17' });
		expect(
			(await api('PATCH', '/me/prefs', { cookie: teen.cookie, body: { swearMask: false } })).status
		).toBe(403);
	});

	it('default feed tab only takes a real tab', async () => {
		const u = await createUser(env);
		expect(
			(await api('PATCH', '/me/prefs', { cookie: u.cookie, body: { defaultTab: 'top' } })).status
		).toBe(200);
		expect(
			(await api('PATCH', '/me/prefs', { cookie: u.cookie, body: { defaultTab: 'nope' } })).status
		).toBe(400);
	});
});

describe('teens move to 18+ after their birthday (4·M6)', () => {
	it('promotes a member who turned 18, and leaves a 17-year-old alone', async () => {
		const now = Date.now();
		const year = new Date(now).getUTCFullYear();
		const grown = await createUser(env, { ageBand: '14-17' });
		const young = await createUser(env, { ageBand: '14-17' });
		await env.DB.batch([
			env.DB.prepare('UPDATE users SET birth_ym = ? WHERE id = ?').bind(
				`${year - 19}-01`,
				grown.id
			),
			env.DB.prepare('UPDATE users SET birth_ym = ? WHERE id = ?').bind(`${year - 16}-01`, young.id)
		]);
		await promoteAdults(env, undefined, now);
		const band = async (id: string) =>
			(await env.DB.prepare('SELECT age_band FROM users WHERE id = ?')
				.bind(id)
				.first<{ age_band: string }>())!.age_band;
		expect(await band(grown.id)).toBe('18+');
		expect(await band(young.id)).toBe('14-17');
	});
});

describe('Privacy and safety (4·M9)', () => {
	it('saves up to 50 muted words', async () => {
		const u = await createUser(env);
		const ok = await api('PUT', '/me/muted-words', {
			cookie: u.cookie,
			body: { words: ['Crypto', 'crypto', 'nft'] }
		});
		expect(await ok.data()).toEqual({ words: ['crypto', 'nft'] });
		const many = Array.from({ length: 51 }, (_, i) => `w${i}`);
		expect(
			(await api('PUT', '/me/muted-words', { cookie: u.cookie, body: { words: many } })).status
		).toBe(400);
	});

	it('matches muted words as whole words', () => {
		expect(hasMutedWord('Buy this NFT now', ['nft'])).toBe(true);
		expect(hasMutedWord('nftables firewall', ['nft'])).toBe(false);
		expect(hasMutedWord('', ['nft'])).toBe(false);
	});

	it('"People I follow" mentions skip strangers', async () => {
		const target = await createUser(env);
		const stranger = await createUser(env);
		const friend = await createUser(env);
		await env.DB.batch([
			env.DB.prepare(
				`UPDATE users SET prefs = json_set(prefs, '$.mentions', 'following') WHERE id = ?`
			).bind(target.id),
			env.DB.prepare(
				"INSERT INTO follows (follower_id, followee_type, followee_id) VALUES (?, 'user', ?)"
			).bind(target.id, friend.id)
		]);
		await notifyMentions(
			env,
			{ id: stranger.id, displayName: 'S' },
			`hi @${target.handle}`,
			'post:x',
			'/'
		);
		await notifyMentions(
			env,
			{ id: friend.id, displayName: 'F' },
			`hi @${target.handle}`,
			'post:y',
			'/'
		);
		const rows = await env.DB.prepare(
			"SELECT actor_id FROM notifications WHERE user_id = ? AND type = 'mention'"
		)
			.bind(target.id)
			.all<{ actor_id: string }>();
		expect(rows.results.map((r) => r.actor_id)).toEqual([friend.id]);
	});

	it('teens can’t allow search engines', async () => {
		const teen = await createUser(env, { ageBand: '14-17' });
		expect(
			(await api('PATCH', '/me/prefs', { cookie: teen.cookie, body: { searchIndex: true } })).status
		).toBe(403);
	});
});

describe('account edge cases (4·L2, L4, L5)', () => {
	it('typing "@handle" confirms deletion', async () => {
		const u = await createUser(env);
		await env.DB.prepare('UPDATE sessions SET reauth_at = ? WHERE user_id = ?')
			.bind(Date.now(), u.id)
			.run();
		const res = await api('POST', '/me/delete', {
			cookie: u.cookie,
			body: { handle: '@' + u.handle }
		});
		expect(res.status).toBe(200);
		await settle(env);
	});

	it('a mute doesn’t cancel a scheduled deletion', async () => {
		const admin = await createUser(env, { role: 'admin' });
		const u = await createUser(env);
		const id = ulid();
		await env.DB.prepare(
			`INSERT INTO posts (id, author_id, type, title, body, body_masked, body_html, body_html_masked, flair, last_activity_at, created_at, slug)
			 VALUES (?, ?, 'post', 'T', 'b', 'b', '<p>b</p>', '<p>b</p>', 'discussion', 0, 0, 't')`
		)
			.bind(id, u.id)
			.run();
		await env.DB.prepare(
			"UPDATE users SET status = 'deleting', deletion_requested_at = ? WHERE id = ?"
		)
			.bind(Date.now(), u.id)
			.run();
		await api('POST', '/admin/actions', {
			cookie: admin.cookie,
			body: { action: 'mute_24h', target: 'post:' + id, rule: 'spam', reason: 'Spam' }
		});
		await settle(env);
		const row = await env.DB.prepare('SELECT status FROM users WHERE id = ?')
			.bind(u.id)
			.first<{ status: string }>();
		expect(row?.status).toBe('deleting');
	});

	it('reclaiming an old handle someone else now has says it’s taken', async () => {
		const a = await createUser(env);
		const b = await createUser(env);
		const old = 'reclaim' + a.id.slice(-6).toLowerCase();
		await env.DB.batch([
			env.DB.prepare(
				'INSERT INTO handle_history (old_handle, user_id, released_at) VALUES (?, ?, ?)'
			).bind(old, a.id, 0),
			env.DB.prepare('UPDATE users SET handle = ? WHERE id = ?').bind(old, b.id)
		]);
		const res = await api('PATCH', '/me/profile', { cookie: a.cookie, body: { handle: old } });
		expect(res.status).toBe(409);
	});

	it('an under-18 member who is not a Builder cannot import builds at step 3', async () => {
		const teen = await createUser(env, { status: 'onboarding', ageBand: '14-17' });
		await env.DB.prepare('UPDATE users SET onboarding_step = 3 WHERE id = ?').bind(teen.id).run();
		const res = await api('POST', '/onboarding/3', {
			cookie: teen.cookie,
			body: { builds: [{ repo: 'kiln', oneLiner: 'A kiln' }], contentAck: true }
		});
		expect(res.status).toBe(403);
		expect((await res.data()).error.code).toBe('builds_teen');
	});
});
