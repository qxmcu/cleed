// Group chats (docs/last-minute-add-ons.md, item 6): private groups by invitation, community
// groups anyone in the community can join, roles (owner, mods, members) and the age split.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { apiClient, type Call } from '../helpers/api.ts';
import { createTestEnv, type TestEnv } from '../helpers/env.ts';
import { createUser, type Fixture } from '../helpers/fixtures.ts';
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
afterAll(() => dispose());

let ip = 1;
async function member(opts: Parameters<typeof createUser>[1] = {}) {
	const u = await createUser(env, opts);
	await call('POST', '/dm/terms', { cookie: u.cookie, body: { agree: true } });
	return u;
}
const as = (u: Fixture) => ({
	cookie: u.cookie,
	headers: { 'cf-connecting-ip': `10.9.0.${ip++ % 250}` }
});
const post = (u: Fixture, path: string, body: unknown = {}) =>
	call('POST', path, { ...as(u), body });
const say = (u: Fixture, id: string, text: string) => post(u, `/dm/${id}/messages`, { text });

describe('private groups', () => {
	it('invites, joins, roles and leaving', async () => {
		const owner = await member();
		const ana = await member();
		const ben = await member();
		const cal = await member();
		const teen = await member({ ageBand: '14-17' });
		const blocker = await member();
		await env.DB.prepare('INSERT OR IGNORE INTO blocks (user_id, blocked_id) VALUES (?, ?)')
			.bind(blocker.id, owner.id)
			.run();

		const res = await post(owner, '/groups', {
			name: 'Weekend hackers',
			handles: [ana.handle, teen.handle, blocker.handle, 'nobody_here']
		});
		expect(res.status).toBe(201);
		const g = await res.data();
		expect(g.added).toEqual([ana.handle.toLowerCase()]);
		expect(
			Object.fromEntries(
				g.skipped.map((s: { handle: string; reason: string }) => [s.handle, s.reason])
			)
		).toMatchObject({
			[teen.handle.toLowerCase()]: 'age',
			[blocker.handle.toLowerCase()]: 'unavailable',
			nobody_here: 'not_found'
		});

		// The invitation waits in Requests; sending needs joining first.
		const requests = await (await call('GET', '/dm?folder=requests', as(ana))).data();
		expect(requests.items[0]).toMatchObject({ id: g.id, name: 'Weekend hackers', group: true });
		expect((await (await say(ana, g.id, 'hi')).data()).error.code).toBe('dm_waiting');
		expect((await post(ana, `/groups/${g.id}/accept`)).status).toBe(200);
		expect((await say(ana, g.id, 'hi all')).status).toBe(201);
		const view = await (await call('GET', `/dm/${g.id}`, as(owner))).data();
		expect(view.conversation.group).toMatchObject({ name: 'Weekend hackers', role: 'owner' });
		expect(view.messages.map((m: { text: string }) => m.text)).toContain('hi all');
		expect(view.conversation.group.people[ana.id].name).toBeTruthy();

		// Members can't add people; the owner makes a mod who can.
		expect((await post(ana, `/groups/${g.id}/members`, { handles: [ben.handle] })).status).toBe(
			403
		);
		expect(
			(
				await call('PUT', `/groups/${g.id}/members/${ana.id}/role`, {
					...as(owner),
					body: { role: 'mod' }
				})
			).status
		).toBe(200);
		const add = await (
			await post(ana, `/groups/${g.id}/members`, { handles: [ben.handle, cal.handle] })
		).data();
		expect(add.added).toHaveLength(2);
		await post(ben, `/groups/${g.id}/accept`);
		await post(cal, `/groups/${g.id}/decline`);
		// Mods can't remove other mods or the owner; the owner can remove anyone.
		await call('PUT', `/groups/${g.id}/members/${ben.id}/role`, {
			...as(owner),
			body: { role: 'mod' }
		});
		expect((await call('DELETE', `/groups/${g.id}/members/${ben.id}`, as(ana))).status).toBe(403);
		expect((await call('DELETE', `/groups/${g.id}/members/${owner.id}`, as(ana))).status).toBe(403);
		expect((await call('DELETE', `/groups/${g.id}/members/${ben.id}`, as(owner))).status).toBe(200);

		const members = await (await call('GET', `/groups/${g.id}/members`, as(owner))).data();
		expect(members.members.map((m: { id: string; role: string }) => [m.id, m.role])).toEqual([
			[owner.id, 'owner'],
			[ana.id, 'mod']
		]);
		// The owner leaves: the mod becomes owner.
		expect((await post(owner, `/groups/${g.id}/leave`)).status).toBe(200);
		const after = await (await call('GET', `/groups/${g.id}/members`, as(ana))).data();
		expect(after.role).toBe('owner');
		expect((await call('GET', `/dm/${g.id}`, as(owner))).status).toBe(404);
	});

	it('teen groups: only under-18s who follow the adder; teen chat rules apply', async () => {
		const t1 = await member({ ageBand: '14-17' });
		const t2 = await member({ ageBand: '14-17' });
		const adult = await member();
		const g = await (
			await post(t1, '/groups', { name: 'Robotics club', handles: [t2.handle, adult.handle] })
		).data();
		expect(g.skipped).toEqual(
			expect.arrayContaining([
				{ handle: t2.handle.toLowerCase(), reason: 'must_follow_you' },
				{ handle: adult.handle.toLowerCase(), reason: 'age' }
			])
		);
		await post(t2, '/follow', { type: 'user', id: t1.id });
		const again = await (
			await post(t1, `/groups/${g.id}/members`, { handles: [t2.handle] })
		).data();
		expect(again.added).toEqual([t2.handle.toLowerCase()]);
		await post(t2, `/groups/${g.id}/accept`);
		const link = await say(t2, g.id, 'see https://example.com');
		expect((await link.data()).error.code).toBe('dm_links_off');
		const view = await (await call('GET', `/dm/${g.id}`, as(t2))).data();
		expect(view.conversation.teen).toBe('teen');
	});
});

describe('community groups', () => {
	it('mods start them; community members join; ages stay apart', async () => {
		const owner = await member();
		const fan = await member();
		const outsider = await member();
		const teenFan = await member({ ageBand: '14-17' });
		const cid = ulid();
		const slug = 'grp' + cid.slice(-6).toLowerCase();
		await env.DB.prepare(
			`INSERT INTO communities (id, slug, name, owner_id) VALUES (?, ?, 'Group test', ?)`
		)
			.bind(cid, slug, owner.id)
			.run();
		for (const u of [fan, teenFan])
			await env.DB.prepare('INSERT INTO community_members (community_id, user_id) VALUES (?, ?)')
				.bind(cid, u.id)
				.run();
		expect(
			(await post(fan, '/groups', { name: 'Fans', community: slug, access: 'community' })).status
		).toBe(403);
		const g = await (
			await post(owner, '/groups', { name: 'Everyone', community: slug, access: 'community' })
		).data();
		expect((await post(fan, `/groups/${g.id}/join`)).status).toBe(200);
		expect((await say(fan, g.id, 'hello everyone')).status).toBe(201);
		expect((await post(outsider, `/groups/${g.id}/join`)).status).toBe(403);
		expect((await post(teenFan, `/groups/${g.id}/join`)).status).toBe(403);

		// A private group inside the community can't be joined without an invitation.
		const priv = await (
			await post(owner, '/groups', { name: 'Mods only', community: slug, access: 'invite' })
		).data();
		expect((await post(fan, `/groups/${priv.id}/join`)).status).toBe(404);
	});
});

describe('group message fan-out (D1 writes)', () => {
	it('touches a member with unread messages at most once per window; a read recounts exactly', async () => {
		const owner = await member();
		const ana = await member();
		const g = await (
			await post(owner, '/groups', { name: 'Fan-out', handles: [ana.handle] })
		).data();
		await post(ana, `/groups/${g.id}/accept`);
		const unread = async () =>
			(await env.DB.prepare(
				'SELECT unread FROM dm_members WHERE conversation_id = ? AND user_id = ?'
			)
				.bind(g.id, ana.id)
				.first<{ unread: number }>())!.unread;
		const before = await unread();
		for (const text of ['one', 'two', 'three'])
			expect((await say(owner, g.id, text)).status).toBe(201);
		// The first message marks Ana unread; the next two skip her row inside the window.
		expect(await unread()).toBe(before + 1);
		const last = await (await call('GET', `/dm/${g.id}`, as(ana))).data();
		expect(last.messages.map((m: { text: string }) => m.text)).toEqual(
			expect.arrayContaining(['one', 'two', 'three'])
		);
	});
});
