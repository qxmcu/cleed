// Bug-hunt batch 5 (docs/reviews/bug-hunt-2026-12-14.md, section 7): messages, group chats,
// notifications, email and chat storage.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { apiClient, type Call } from '../helpers/api.ts';
import { createTestEnv, settle, type TestEnv } from '../helpers/env.ts';
import { createUser, type Fixture } from '../helpers/fixtures.ts';
import { bundle } from '#lib/server/notify/flush.ts';
import { appendStatements, notifyGroups } from '#lib/server/dm/service.ts';
import { departGroups } from '#lib/server/dm/groups.ts';
import { pruneDmMedia, DM_MEDIA_TTL_MS } from '#lib/server/dm/storage.ts';
import { retryEmails, sendEmail } from '#lib/server/email.ts';
import { ulid } from '#lib/shared/ulid.ts';

let env: TestEnv;
let dispose: () => Promise<void>;
let call: Call;

beforeAll(async () => {
	const DM_ROOM = {
		idFromName: (name: string) => name,
		get: () => ({ publish: async () => 1, kick: async () => {}, ticket: async () => {} })
	};
	({ env, dispose } = await createTestEnv({
		DM_ROOM: DM_ROOM as unknown as Env['DM_ROOM'],
		DM_SOCKET_ORIGIN: 'ws://localhost:8790'
	}));
	call = apiClient(env);
});
afterAll(async () => {
	await settle(env);
	await dispose?.();
});

let ip = 1;
async function member(opts: Parameters<typeof createUser>[1] = {}) {
	const u = await createUser(env, opts);
	await call('POST', '/dm/terms', { cookie: u.cookie, body: { agree: true } });
	return u;
}
const as = (u: Fixture) => ({
	cookie: u.cookie,
	headers: { 'cf-connecting-ip': `10.7.0.${ip++ % 250}` }
});
const post = (u: Fixture, path: string, body: unknown = {}) =>
	call('POST', path, { ...as(u), body });
const start = (from: Fixture, to: Fixture, text = 'hello there, about your build') =>
	post(from, '/dm', { to: to.handle, text });
const row = <T>(sql: string, ...args: unknown[]) =>
	env.DB.prepare(sql)
		.bind(...args)
		.first<T>();

describe('direct messages', () => {
	it('M3: groups don’t count toward the 5 requests a day', async () => {
		const me = await member();
		for (let i = 0; i < 5; i++)
			expect((await post(me, '/groups', { name: `Group ${i}` })).status).toBe(201);
		const other = await member();
		expect((await start(me, other)).status).toBe(201);
	});

	it('M2: blocking from a request clears the badge and the request', async () => {
		const sender = await member();
		const receiver = await member();
		const { id } = await (await start(sender, receiver)).data();
		expect((await post(receiver, `/block/${sender.id}`)).status).toBeLessThan(300);
		await settle(env);
		const m = await row<{ unread: number; folder: string }>(
			'SELECT unread, folder FROM dm_members WHERE conversation_id = ? AND user_id = ?',
			id,
			receiver.id
		);
		expect(m).toEqual({ unread: 0, folder: 'hidden' });
	});

	it('M6: a retry with the same client id doesn’t send twice', async () => {
		const a = await member();
		const b = await member();
		await env.DB.prepare(
			`INSERT INTO follows (follower_id, followee_type, followee_id) VALUES (?, 'user', ?), (?, 'user', ?)`
		)
			.bind(a.id, b.id, b.id, a.id)
			.run();
		const { id } = await (await start(a, b)).data();
		await post(b, `/dm/${id}/accept`);
		const body = { text: 'only once', clientId: 'tmp-123456789-abc' };
		const first = await (await post(a, `/dm/${id}/messages`, body)).data();
		const again = await (await post(a, `/dm/${id}/messages`, body)).data();
		expect(again.id).toBe(first.id);
		const n = await row<{ n: number }>(
			'SELECT count(*) AS n FROM dm_messages WHERE conversation_id = ? AND client_id = ?',
			id,
			body.clientId
		);
		expect(n?.n).toBe(1);
	});

	it('M4: multi-chat message bundles open the inbox', () => {
		const p = (group: string) => ({
			type: 'dm' as const,
			text: 'x',
			url: `/messages/${group}`,
			group
		});
		expect(bundle([p('a'), p('b')]).url).toBe('/messages');
		expect(bundle([p('a'), { ...p('b'), type: 'follow' as never }]).url).toBe('/notifications');
	});
});

describe('groups', () => {
	it('M9: only invalid handles create no group', async () => {
		const owner = await member();
		const res = await post(owner, '/groups', { name: 'Typos', handles: ['Asha Rao'] });
		expect(res.status).toBe(400);
		const n = await row<{ n: number }>(
			"SELECT count(*) AS n FROM dm_conversations WHERE requester_id = ? AND kind = 'group'",
			owner.id
		);
		expect(n?.n).toBe(0);
	});

	it('M10: group messages queue one push per member until they read', async () => {
		const owner = await member();
		const people = [await member(), await member(), await member()];
		const { id } = await (await post(owner, '/groups', { name: 'Ship club' })).data();
		await post(owner, `/groups/${id}/members`, { handles: people.map((p) => p.handle) });
		await settle(env);
		// Invites were queued and the first few sent straight away; the job sends the rest.
		await notifyGroups(env, { budget: 10, flush: false });
		const due = async () =>
			(
				await row<{ n: number }>(
					'SELECT count(*) AS n FROM dm_members WHERE conversation_id = ? AND notify_due = 1',
					id
				)
			)?.n;
		expect(await due()).toBe(0);
		for (const p of people) await post(p, `/groups/${id}/accept`);
		await post(owner, `/dm/${id}/messages`, { text: 'first' });
		await settle(env);
		// Three members reached; two were told right away, one waits for the job.
		expect(await due()).toBe(1);
		// The next message (stored directly, without the inline send) queues nobody new: everyone
		// it reaches already has unread messages from the last 30 minutes.
		await notifyGroups(env, { budget: 10, flush: false });
		expect(await due()).toBe(0);
		await env.DB.batch(
			appendStatements(
				env,
				{ id },
				{ id: ulid(), sender: owner.id, kind: 'text', bodyEnc: null, now: Date.now() }
			)
		);
		expect(await due()).toBe(0);
		// After reading, the next message queues them again.
		const reader = people[0]!;
		await post(reader, `/dm/${id}/read`, {});
		await env.DB.batch(
			appendStatements(
				env,
				{ id },
				{ id: ulid(), sender: owner.id, kind: 'text', bodyEnc: null, now: Date.now() }
			)
		);
		expect(await due()).toBe(1);
		expect(await notifyGroups(env, { budget: 10, flush: false })).toBe(1);
		const queued = await row<{ n: number }>(
			`SELECT count(*) AS n FROM notify_outbox WHERE user_id = ? AND json_extract(payload, '$.group') = ?`,
			reader.id,
			`dm:${id}`
		);
		expect(queued?.n).toBeGreaterThan(0);
		const last = reader;
		// Reading the chat drops pushes still waiting for it.
		await post(last, `/dm/${id}/read`, {});
		for (const p of people) await post(p, `/dm/${id}/read`, {});
		const left = await row<{ n: number }>(
			`SELECT count(*) AS n FROM notify_outbox WHERE json_extract(payload, '$.group') = ?`,
			`dm:${id}`
		);
		expect(left?.n).toBe(0);
	});

	it('M7: removed members can’t rejoin a community group by themselves; leaving the community leaves its groups', async () => {
		const cid = (await row<{ id: string }>("SELECT id FROM communities WHERE slug = 'builders'"))!
			.id;
		const mod = await member();
		const ana = await member();
		await env.DB.batch([
			env.DB.prepare('INSERT INTO community_mods (community_id, user_id) VALUES (?, ?)').bind(
				cid,
				mod.id
			),
			env.DB.prepare(
				'INSERT OR IGNORE INTO community_members (community_id, user_id) VALUES (?, ?), (?, ?)'
			).bind(cid, mod.id, cid, ana.id)
		]);
		const { id } = await (
			await post(mod, '/groups', {
				name: 'Builders chat',
				community: 'builders',
				access: 'community'
			})
		).data();
		expect((await post(ana, `/groups/${id}/join`)).status).toBe(200);
		expect((await call('DELETE', `/groups/${id}/members/${ana.id}`, as(mod))).status).toBe(200);
		expect((await post(ana, `/groups/${id}/join`)).status).toBe(403);
		// An invite lifts it; leaving the community then takes them out.
		await post(mod, `/groups/${id}/members`, { handles: [ana.handle] });
		await post(ana, `/groups/${id}/accept`);
		await post(ana, '/communities/builders/leave');
		const still = await row(
			'SELECT 1 FROM dm_members WHERE conversation_id = ? AND user_id = ?',
			id,
			ana.id
		);
		expect(still).toBeNull();
	});

	it('M8: an owner who is banned or deleted hands the group on', async () => {
		const owner = await member();
		const ana = await member();
		const { id } = await (await post(owner, '/groups', { name: 'Handoff' })).data();
		await post(owner, `/groups/${id}/members`, { handles: [ana.handle] });
		await post(ana, `/groups/${id}/accept`);
		await departGroups(env, owner.id, { ownerOnly: true });
		const roles = await env.DB.prepare(
			'SELECT user_id, role FROM dm_members WHERE conversation_id = ? ORDER BY role'
		)
			.bind(id)
			.all<{ user_id: string; role: string }>();
		expect(roles.results).toEqual(
			expect.arrayContaining([
				{ user_id: owner.id, role: 'member' },
				{ user_id: ana.id, role: 'owner' }
			])
		);
		await departGroups(env, ana.id);
		const g = await row<{ member_count: number }>(
			'SELECT member_count FROM dm_conversations WHERE id = ?',
			id
		);
		expect(g?.member_count).toBe(1);
	});

	it('L11: clearing a group invitation declines it', async () => {
		const owner = await member();
		const ana = await member();
		const { id } = await (await post(owner, '/groups', { name: 'Clear me' })).data();
		await post(owner, `/groups/${id}/members`, { handles: [ana.handle] });
		expect((await post(ana, `/dm/${id}/clear`)).status).toBeLessThan(300);
		const g = await row<{ member_count: number }>(
			'SELECT member_count FROM dm_conversations WHERE id = ?',
			id
		);
		expect(g?.member_count).toBe(1);
	});
});

describe('storage and email', () => {
	it('L1: GIPHY GIFs in chats never expire', async () => {
		const a = await member();
		const b = await member();
		const { id } = await (await start(a, b)).data();
		const old = Date.now() - DM_MEDIA_TTL_MS - 86_400_000;
		const msg = ulid();
		await env.DB.prepare(
			`INSERT INTO dm_messages (id, conversation_id, seq, sender_id, kind, media_sha, media_alt, created_at)
			 VALUES (?, ?, 99, ?, 'image', 'giphy:abcDEF123', 'A cat', ?)`
		)
			.bind(msg, id, a.id, old)
			.run();
		await pruneDmMedia(env);
		const r = await row<{ media_sha: string | null }>(
			'SELECT media_sha FROM dm_messages WHERE id = ?',
			msg
		);
		expect(r?.media_sha).toBe('giphy:abcDEF123');
	});

	it('L7: an email Resend refused is retried, and given up on after 3 tries', async () => {
		let calls = 0;
		const real = globalThis.fetch;
		globalThis.fetch = (async () => {
			calls++;
			return new Response('{}', { status: 500 });
		}) as typeof fetch;
		try {
			const mailEnv = { ...env, EMAIL_MODE: 'resend', RESEND_API_KEY: 're_test' };
			const { id } = await sendEmail(mailEnv, {
				to: 'parent@example.com',
				template: 'security_test',
				subject: 'Test',
				body: 'Body'
			});
			const status = async () =>
				(await row<{ status: string; attempts: number }>(
					'SELECT status, attempts FROM email_outbox WHERE id = ?',
					id
				))!;
			expect(await status()).toEqual({ status: 'queued', attempts: 1 });
			await retryEmails(mailEnv);
			expect(await status()).toEqual({ status: 'queued', attempts: 2 });
			await retryEmails(mailEnv);
			expect(await status()).toEqual({ status: 'failed', attempts: 3 });
			expect(calls).toBeGreaterThanOrEqual(3);
		} finally {
			globalThis.fetch = real;
		}
	});
});
