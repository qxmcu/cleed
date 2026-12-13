import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { apiClient, type Call } from '../helpers/api.ts';
import { createTestEnv, settle, waitUntilFor, type TestEnv } from '../helpers/env.ts';
import { count, createUser, Jar, type Fixture } from '../helpers/fixtures.ts';
import {
	moderationProviders,
	deterministicModerationProvider
} from '#lib/server/moderation/provider.ts';

import { APPEAL_COOKIE } from '#lib/server/auth/appeal-session.ts';
import { oauthCallback, startOAuth } from '#lib/server/auth/oauth.ts';
import { expireTrackA } from '#lib/server/moderation/cases.ts';
import { DAY } from '#lib/server/moderation/policy.ts';
import { encodeIdentity } from '../stub/server.ts';

let env: TestEnv;
let dispose: () => Promise<void>;
let call: Call;
let admin: Fixture;
let reviewer: Fixture;
let author: Fixture;
let reader: Fixture;

beforeAll(async () => {
	({ env, dispose } = await createTestEnv());
	moderationProviders.set(
		env,
		deterministicModerationProvider({
			'queue fixture': { spam: true },
			'tone fixture': { personal_attack: true },
			'mature fixture': { mature: true }
		})
	);
	call = apiClient(env);
	admin = await createUser(env, { role: 'admin' });
	reviewer = await createUser(env, { role: 'admin' });
	author = await createUser(env);
	reader = await createUser(env);
});
afterAll(() => dispose?.());

async function publish(title: string) {
	const res = await call('POST', '/posts', {
		cookie: author.cookie,
		body: {
			type: 'post',
			title,
			body: 'Some details for this moderation fixture.',
			flair: 'ask',
			contentAck: true
		}
	});
	expect(res.status).toBe(201);
	const { id } = await res.data();
	await settle(env);
	return id as string;
}

describe('moderation API', () => {
	it('requires the admin role even on unrecognized admin API paths', async () => {
		for (const path of [
			'/admin',
			'/admin/',
			'/admin/queue',
			'/%61dmin/queue',
			'/admin/items/nope',
			'/admin/future'
		]) {
			expect((await call('GET', path)).status).toBe(401);
			expect((await call('GET', path, { cookie: reader.cookie })).status).toBe(403);
		}
	});
	it('marks Cloudflare usage cards as not configured when analytics secrets are missing', async () => {
		const res = await call('GET', '/admin/metrics', { cookie: admin.cookie });
		expect(res.status).toBe(200);
		const { usage } = await res.data();
		const card = (name: string) => usage.find((m: { name: string }) => m.name === name);
		expect(card('Worker requests')).toMatchObject({ value: null, notConfigured: true });
		expect(card('D1 rows read')).toMatchObject({ value: null, notConfigured: true });
		expect(card('KV writes')).toMatchObject({ notConfigured: false });
	});
	it('holds spam, keeps its labels private, and restores it after logged human approval', async () => {
		const id = await publish('queue fixture');
		expect((await call('GET', `/posts/${id}`, { cookie: reader.cookie })).status).toBe(404);
		const mine = await (await call('GET', `/posts/${id}`, { cookie: author.cookie })).data();
		expect(mine.labels).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ labels: expect.arrayContaining(['spam']) })
			])
		);
		const queue = await (await call('GET', '/admin/queue', { cookie: admin.cookie })).data();
		expect(queue.items).toEqual(
			expect.arrayContaining([expect.objectContaining({ target: `post:${id}` })])
		);
		const approval = await call('POST', '/admin/actions', {
			cookie: admin.cookie,
			body: { action: 'approve', target: `post:${id}`, reason: 'False positive' }
		});
		expect(approval.status).toBe(201);
		const live = await call('GET', `/posts/${id}`, { cookie: reader.cookie });
		expect(live.status).toBe(200);
		expect(await live.data()).not.toHaveProperty('labels');
		expect(
			await count(env, 'moderation_actions', 'target = ? AND actor_id = ?', `post:${id}`, admin.id)
		).toBe(1);
	});
	it('makes the tone and Mature checks private and advisory', async () => {
		const tone = await call('POST', '/moderation/suggest', {
			cookie: author.cookie,
			body: { kind: 'tone', text: 'tone fixture' }
		});
		expect(await tone.data()).toEqual({ suggest: true });
		const mature = await call('POST', '/moderation/suggest', {
			cookie: author.cookie,
			body: { kind: 'mature', text: 'mature fixture' }
		});
		expect(await mature.data()).toEqual({ suggest: true });
	});
	it('allows exactly one appeal and restores removed content after independent review', async () => {
		const id = await publish('Appeal fixture');
		const target = `post:${id}`;
		const strike = await call('POST', '/admin/actions', {
			cookie: admin.cookie,
			body: { action: 'strike', target, rule: 'spam', reason: 'Spam concern', remove: true }
		});
		expect(strike.status).toBe(201);
		const { id: decision } = await strike.data();
		const payload = { decision, text: 'Context for the decision' };
		expect((await call('POST', '/appeals', { cookie: reader.cookie, body: payload })).status).toBe(
			404
		);
		expect((await call('POST', '/appeals', { cookie: author.cookie, body: payload })).status).toBe(
			201
		);
		expect((await call('POST', '/appeals', { cookie: author.cookie, body: payload })).status).toBe(
			409
		);
		const resolution = { decision, outcome: 'overturned', reason: 'Context verified' };
		expect(
			(await call('POST', '/admin/appeals/resolve', { cookie: admin.cookie, body: resolution }))
				.status
		).toBe(403);
		expect(
			(await call('POST', '/admin/appeals/resolve', { cookie: reviewer.cookie, body: resolution }))
				.status
		).toBe(200);
		expect(await count(env, 'strikes', 'action_id = ?', decision)).toBe(0);
		expect((await call('GET', `/posts/${id}`, { cookie: reader.cookie })).status).toBe(200);
		const log = await (await call('GET', '/modlog')).data();
		expect(log.items).toEqual(
			expect.arrayContaining([expect.objectContaining({ action: 'appeal_overturned' })])
		);
		expect(JSON.stringify(log)).not.toContain(author.handle);
		expect(JSON.stringify(log)).not.toContain(admin.id);
		expect(JSON.stringify(log)).not.toContain(payload.text);
	});
});

describe('Track A', () => {
	it('revokes normal sessions, verifies only an already linked provider, and expires the narrow credential', async () => {
		const linked = await createUser(env, { providerUserId: '88332' });
		const created = await call('POST', '/posts', {
			cookie: linked.cookie,
			body: {
				type: 'post',
				body: 'Track A moderation fixture.',
				flair: 'ask',
				contentAck: true
			}
		});
		expect(created.status).toBe(201);
		const post = await created.data();
		await settle(env);
		const ban = await call('POST', '/admin/actions', {
			cookie: admin.cookie,
			body: {
				action: 'ban_a',
				target: 'post:' + post.id,
				rule: 'doxxing',
				reason: 'Severe violation',
				evidenceSummary: 'A moderator reviewed the published content.'
			}
		});
		expect(ban.status).toBe(201);
		const { id } = await ban.data();
		expect(await count(env, 'sessions', 'user_id = ?', linked.id)).toBe(0);
		await settle(env);
		expect(await env.BANS.get('banned:' + linked.id)).toBe(id);
		expect((await call('GET', '/appeals/' + id, { cookie: linked.cookie })).status).toBe(401);

		const missing = await signInForAppeal('88333', id);
		expect(missing.cookie).toBeNull();
		expect(missing.location).not.toContain('/onboarding');
		expect(await count(env, 'identities', 'provider_user_id = ?', '88333')).toBe(0);
		const signed = await signInForAppeal('88332', id);
		expect(signed.location).toBe('/appeal/' + id);
		expect(signed.cookie).toContain('Max-Age=1800');
		const cookie = signed.cookie!.split(';')[0]!;
		for (const path of [
			'/health',
			'/admin',
			'/posts',
			'/posts/' + post.id + '/comments',
			'/posts/' + post.id + '/vote',
			'/messages',
			'/appeals/other',
			'/%61dmin/queue',
			'/appeals/' + id + '/../../posts'
		]) {
			expect((await call('GET', path, { cookie })).status).toBe(403);
			expect((await call('POST', path, { cookie, body: {} })).status).toBe(403);
		}
		expect(
			(await call('POST', '/appeals', { cookie, body: { decision: 'other', text: 'Other' } }))
				.status
		).toBe(403);
		expect((await call('GET', '/appeals/' + id, { cookie })).status).toBe(200);
		expect(
			(await call('POST', '/appeals', { cookie, body: { decision: id, text: 'Appeal context' } }))
				.status
		).toBe(201);
		expect(
			(await call('POST', '/appeals', { cookie, body: { decision: id, text: 'Another appeal' } }))
				.status
		).toBe(409);

		const now = Date.now();
		await env.DB.prepare('UPDATE appeal_sessions SET expires_at = ? WHERE case_id = ?')
			.bind(now - 1, id)
			.run();
		expect((await call('GET', '/appeals/' + id, { cookie })).status).toBe(401);
		await expireTrackA(env, now + DAY);
		expect(await count(env, 'users', "id = ? AND status = 'active'", linked.id)).toBe(1);
		expect(await env.BANS.get('banned:' + linked.id)).toBeNull();
		expect(
			(
				await call('POST', '/admin/confirm/' + id, {
					cookie: reviewer.cookie,
					body: { reason: 'Late confirmation' }
				})
			).status
		).toBe(409);
	});
});

async function signInForAppeal(providerUserId: string, id: string) {
	const jar = new Jar();
	const start = jar.take(
		await startOAuth(
			env,
			new Request('http://localhost:4173/auth/github/start?appeal=' + id),
			'github'
		)
	);
	const authorize = new URL(start.headers.get('location')!);
	authorize.searchParams.set(
		'as',
		encodeIdentity({ id: providerUserId, email: 'member@example.com', verified: true })
	);
	const provider = await fetch(authorize, { redirect: 'manual' });
	const callback = new Request(provider.headers.get('location')!, {
		headers: { cookie: jar.header() }
	});
	const reply = await oauthCallback(env, callback, 'github', waitUntilFor(env));
	return {
		location: reply.headers.get('location'),
		cookie:
			reply.headers.getSetCookie().find((value) => value.startsWith(APPEAL_COOKIE + '=')) ?? null
	};
}

it('scopes community moderation to the assigned community and records moderator actions', async () => {
	const first = 'phase-four-community';
	const second = 'outside-community';
	await env.DB.batch([
		env.DB.prepare(
			"INSERT INTO communities (id, slug, name, owner_id) VALUES (?, ?, 'Moderation fixture', ?)"
		).bind(first, first, reader.id),
		env.DB.prepare("INSERT INTO communities (id, slug, name) VALUES (?, ?, 'Other fixture')").bind(
			second,
			second
		),
		env.DB.prepare(
			'INSERT INTO community_mods (community_id, user_id, is_owner) VALUES (?, ?, 1)'
		).bind(first, reader.id)
	]);
	const id = await publish('Community scope fixture');
	await env.DB.prepare('UPDATE posts SET community_id = ? WHERE id = ?').bind(second, id).run();
	const action = { action: 'lock', target: 'post:' + id, reason: 'Community rule' };
	expect(
		(
			await call('POST', '/communities/' + second + '/mod/actions', {
				body: action,
				cookie: reader.cookie
			})
		).status
	).toBe(403);
	expect(
		(
			await call('POST', '/communities/' + first + '/mod/actions', {
				body: action,
				cookie: reader.cookie
			})
		).status
	).toBe(404);
	await env.DB.prepare('UPDATE posts SET community_id = ? WHERE id = ?').bind(first, id).run();
	expect(
		(
			await call('POST', '/communities/' + first + '/mod/actions', {
				body: action,
				cookie: author.cookie
			})
		).status
	).toBe(403);
	expect(
		(
			await call('POST', '/communities/' + first + '/mod/actions', {
				body: action,
				cookie: reader.cookie
			})
		).status
	).toBe(201);
	expect(
		await count(
			env,
			'moderation_actions',
			'actor_id = ? AND community_id = ? AND action = ?',
			reader.id,
			first,
			'community_lock'
		)
	).toBe(1);
});

it('hides Mature content at the server for teens and signed-out readers', async () => {
	const teen = await createUser(env, { ageBand: '14-17', prefs: { showMature: true } });
	const adult = await createUser(env, { prefs: { showMature: true } });
	const id = await publish('Mature access fixture');
	const changed = await call('POST', '/admin/actions', {
		cookie: admin.cookie,
		body: {
			action: 'mark_mature',
			target: 'post:' + id,
			reason: 'Needs age filter'
		}
	});
	expect(changed.status).toBe(201);
	for (const cookie of [undefined, teen.cookie]) {
		expect((await call('GET', '/posts/' + id, { cookie })).status).toBe(404);
		expect((await call('GET', '/posts/' + id + '/comments', { cookie })).status).toBe(404);
	}
	const visible = await call('GET', '/posts/' + id, { cookie: adult.cookie });
	expect(visible.status).toBe(200);
	expect((await visible.data()).matureMode).toBe('blurred');
});

it('checks links against the blocklist before the models and leaves the member eligible to write', async () => {
	const control = await call('PATCH', '/admin/controls', {
		cookie: admin.cookie,
		body: {
			key: 'blocked_hosts',
			value: ['blocked.example'],
			reason: 'Known unsafe host for the fixture'
		}
	});
	expect(control.status).toBe(200);
	const response = await call('POST', '/posts', {
		cookie: author.cookie,
		body: {
			type: 'post',
			body: 'See https://sub.blocked.example./path for the fixture.',
			flair: 'ask'
		}
	});
	expect(response.status).toBe(201);
	const { id } = await response.data();
	await settle(env);
	expect(await count(env, 'posts', "id = ? AND status = 'removed'", id)).toBe(1);
	expect(await count(env, 'users', "id = ? AND status = 'active'", author.id)).toBe(1);
	expect(await count(env, 'moderation_actions', 'target = ?', 'post:' + id)).toBe(0);
});
