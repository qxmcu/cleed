// Bug-hunt batch 4 (docs/reviews/bug-hunt-2026-12-14.md, section 6): moderation, appeals,
// admin, community mods and AI review, plus founder protection (decided in chat, 14 Dec 2026).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { apiClient, type Call } from '../helpers/api.ts';
import { createTestEnv, settle, type TestEnv } from '../helpers/env.ts';
import { createUser, type Fixture } from '../helpers/fixtures.ts';
import { ulid } from '#lib/shared/ulid.ts';

let env: TestEnv;
let dispose: () => Promise<void>;
let api: Call;
let founder: Fixture;
let coAdmin: Fixture;

beforeAll(async () => {
	({ env, dispose } = await createTestEnv());
	api = apiClient(env);
	founder = await createUser(env, { role: 'admin' });
	coAdmin = await createUser(env, { role: 'admin' });
	await env.DB.prepare('UPDATE users SET is_founder = 1 WHERE id = ?').bind(founder.id).run();
});
afterAll(async () => {
	await settle(env);
	await dispose?.();
});

async function post(by: Fixture, community: string | null = null) {
	const id = ulid();
	await env.DB.prepare(
		`INSERT INTO posts (id, author_id, type, title, body, body_masked, body_html, body_html_masked, flair,
		                    community_id, last_activity_at, created_at, slug)
		 VALUES (?, ?, 'discussion', 'T', 'B', 'B', '<p>B</p>', '<p>B</p>', 'discussion', ?, ?, ?, 't')`
	)
		.bind(id, by.id, community, Date.now(), Date.now())
		.run();
	return id;
}

async function comment(by: Fixture, postId: string) {
	const id = ulid();
	await env.DB.prepare(
		`INSERT INTO comments (id, post_id, author_id, body, body_masked, body_html, body_html_masked, status, created_at)
		 VALUES (?, ?, ?, 'c', 'c', 'c', 'c', 'live', ?)`
	)
		.bind(id, postId, by.id, Date.now())
		.run();
	return id;
}

const report = (who: Fixture, target: string, reason = 'spam') =>
	api('POST', '/reports', { cookie: who.cookie, body: { target, reason } });
const reportStatus = async (target: string) =>
	(
		await env.DB.prepare('SELECT status FROM reports WHERE target = ? ORDER BY id')
			.bind(target)
			.all<{
				status: string;
			}>()
	).results.map((r) => r.status);
const community = async (slug: string) =>
	(await env.DB.prepare('SELECT id FROM communities WHERE slug = ?')
		.bind(slug)
		.first<{ id: string }>())!.id;

const change = (who: Fixture, id: string, operation: string) =>
	api('PATCH', `/admin/users/${id}`, { cookie: who.cookie, body: { operation, reason: 'test' } });
const act = (who: Fixture, body: Record<string, unknown>) =>
	api('POST', '/admin/actions', { cookie: who.cookie, body: { reason: 'test', ...body } });

describe('founder protection', () => {
	it('only the founder adds or removes admins, and the founder can’t be demoted', async () => {
		const member = await createUser(env);
		expect((await change(coAdmin, member.id, 'grant_admin')).status).toBe(403);
		expect((await change(coAdmin, founder.id, 'revoke_admin')).status).toBe(403);
		expect((await change(founder, founder.id, 'revoke_admin')).status).toBe(403);
		expect((await change(founder, member.id, 'grant_admin')).status).toBe(200);
		expect((await change(founder, member.id, 'revoke_admin')).status).toBe(200);
	});

	it('a co-admin can’t ban, strike or moderate the founder or their posts', async () => {
		const id = await post(founder);
		const ban = await act(coAdmin, {
			action: 'ban_a',
			target: `user:${founder.id}`,
			rule: 'doxxing',
			evidenceSummary: 'Test'
		});
		expect(ban.status).toBe(403);
		expect(
			(await act(coAdmin, { action: 'strike', target: `user:${founder.id}`, rule: 'spam' })).status
		).toBe(403);
		expect(
			(await act(coAdmin, { action: 'remove', target: `post:${id}`, rule: 'spam' })).status
		).toBe(403);
		const row = await env.DB.prepare('SELECT status, role FROM users WHERE id = ?')
			.bind(founder.id)
			.first<{ status: string; role: string }>();
		expect(row).toEqual({ status: 'active', role: 'admin' });
	});

	it('a co-admin can’t take account actions against another admin', async () => {
		const other = await createUser(env, { role: 'admin' });
		expect((await act(coAdmin, { action: 'nudge', target: `user:${other.id}` })).status).toBe(403);
		expect((await change(coAdmin, other.id, 'revoke_builder')).status).toBe(403);
	});

	it('the database refuses to demote, ban or strike the founder even without the app checks', async () => {
		await expect(
			env.DB.prepare("UPDATE users SET role = 'member' WHERE id = ?").bind(founder.id).run()
		).rejects.toThrow(/founder_protected/);
		await expect(
			env.DB.prepare("UPDATE users SET status = 'banned' WHERE id = ?").bind(founder.id).run()
		).rejects.toThrow(/founder_protected/);
		await expect(
			env.DB.prepare('UPDATE users SET is_founder = 0 WHERE id = ?').bind(founder.id).run()
		).rejects.toThrow(/founder_protected/);
		await expect(
			env.DB.prepare('UPDATE users SET is_founder = 1 WHERE id = ?').bind(coAdmin.id).run()
		).rejects.toThrow();
	});
});

describe('reports with nothing left to decide (M1)', () => {
	it('deleting a reported post closes its reports and AI review flags', async () => {
		const author = await createUser(env);
		const reporter = await createUser(env);
		const id = await post(author);
		expect((await report(reporter, `post:${id}`)).status).toBe(201);
		await env.DB.prepare(
			`INSERT INTO ai_labels (id, target, model, labels, needs_human, content_version, created_at)
			 VALUES (?, ?, 'test', '[]', 1, 0, ?)`
		)
			.bind(ulid(), `post:${id}`, Date.now())
			.run();
		expect((await api('DELETE', `/posts/${id}`, { cookie: author.cookie })).status).toBe(200);
		expect(await reportStatus(`post:${id}`)).toEqual(['dismissed']);
		const flagged = await env.DB.prepare(
			'SELECT count(*) AS n FROM ai_labels WHERE target = ? AND needs_human = 1'
		)
			.bind(`post:${id}`)
			.first<{ n: number }>();
		expect(flagged?.n).toBe(0);
	});

	it('a report on a community opens in triage and Dismiss closes it', async () => {
		const reporter = await createUser(env);
		const target = `community:${await community('memes')}`;
		expect((await report(reporter, target)).status).toBe(201);
		const item = await api('GET', `/admin/triage/item?key=${encodeURIComponent(target)}`, {
			cookie: founder.cookie
		});
		expect(item.status).toBe(200);
		expect(((await item.data()) as { kind: string; url: string }).kind).toBe('closed');
		expect((await act(founder, { action: 'approve', target })).status).toBe(201);
		expect(await reportStatus(target)).toEqual(['dismissed']);
		// Nothing left: the item is gone, and other actions are refused.
		expect(
			(
				await api('GET', `/admin/triage/item?key=${encodeURIComponent(target)}`, {
					cookie: founder.cookie
				})
			).status
		).toBe(404);
		expect((await act(founder, { action: 'remove', target, rule: 'spam' })).status).toBe(400);
	});

	it('approving a deleted comment closes its reports instead of a 404', async () => {
		const author = await createUser(env);
		const reporter = await createUser(env);
		const c = await comment(author, await post(author));
		expect((await report(reporter, `comment:${c}`)).status).toBe(201);
		await env.DB.prepare("UPDATE comments SET status = 'deleted' WHERE id = ?").bind(c).run();
		expect((await act(founder, { action: 'approve', target: `comment:${c}` })).status).toBe(201);
		expect(await reportStatus(`comment:${c}`)).toEqual(['dismissed']);
	});
});

describe('community mod tools (M4, M5, L9, L14)', () => {
	let mod: Fixture;
	let cid: string;
	beforeAll(async () => {
		mod = await createUser(env);
		cid = await community('design');
		await env.DB.prepare('INSERT INTO community_mods (community_id, user_id) VALUES (?, ?)')
			.bind(cid, mod.id)
			.run();
	});
	const modAct = (body: Record<string, unknown>) =>
		api('POST', '/communities/design/mod/actions', {
			cookie: mod.cookie,
			body: { reason: 'Off topic here', ...body }
		});

	it('saving settings keeps the banner shape and the flairs that were sent', async () => {
		await env.DB.prepare(
			`UPDATE communities SET banner = '{"color":"ochre","motif":"sun"}', allowed_flairs = '["discussion"]' WHERE id = ?`
		)
			.bind(cid)
			.run();
		expect(
			(
				await modAct({
					action: 'settings',
					description: 'New words',
					flairs: ['discussion', 'devlog']
				})
			).status
		).toBe(201);
		const row = await env.DB.prepare(
			'SELECT banner, allowed_flairs, description FROM communities WHERE id = ?'
		)
			.bind(cid)
			.first<{ banner: string; allowed_flairs: string; description: string }>();
		expect(JSON.parse(row!.banner)).toEqual({ color: 'ochre', motif: 'sun' });
		expect(JSON.parse(row!.allowed_flairs)).toEqual(['discussion', 'devlog']);
		expect(
			(await modAct({ action: 'settings', banner_color: 'neon', flairs: ['discussion'] })).status
		).toBe(400);
	});

	it('mods remove and restore comments, reports close, and the author hears about it', async () => {
		const author = await createUser(env);
		const reporter = await createUser(env);
		const c = await comment(author, await post(author, cid));
		expect((await report(reporter, `comment:${c}`)).status).toBe(201);
		expect((await modAct({ action: 'remove', target: `comment:${c}` })).status).toBe(201);
		const status = async () =>
			(
				await env.DB.prepare('SELECT status FROM comments WHERE id = ?')
					.bind(c)
					.first<{ status: string }>()
			)?.status;
		expect(await status()).toBe('removed');
		expect(await reportStatus(`comment:${c}`)).toEqual(['actioned']);
		await settle(env);
		const bell = await env.DB.prepare(
			"SELECT target FROM notifications WHERE user_id = ? AND type = 'mod_action' ORDER BY created_at DESC LIMIT 1"
		)
			.bind(author.id)
			.first<{ target: string }>();
		expect(bell?.target).toBe(`comment:${c}`);
		expect((await modAct({ action: 'restore', target: `comment:${c}` })).status).toBe(201);
		expect(await status()).toBe('live');
	});

	it('a comment an admin removed stays removed for community mods', async () => {
		const author = await createUser(env);
		const c = await comment(author, await post(author, cid));
		expect(
			(await act(founder, { action: 'remove', target: `comment:${c}`, rule: 'spam' })).status
		).toBe(201);
		expect((await modAct({ action: 'restore', target: `comment:${c}` })).status).toBe(403);
	});

	it('mods can dismiss reports, and restore a post they removed', async () => {
		const author = await createUser(env);
		const reporter = await createUser(env);
		const id = await post(author, cid);
		expect((await report(reporter, `post:${id}`)).status).toBe(201);
		expect((await modAct({ action: 'dismiss', target: `post:${id}` })).status).toBe(201);
		expect(await reportStatus(`post:${id}`)).toEqual(['dismissed']);
		expect((await modAct({ action: 'remove', target: `post:${id}` })).status).toBe(201);
		expect((await modAct({ action: 'restore', target: `post:${id}` })).status).toBe(201);
		const row = await env.DB.prepare('SELECT community_hidden, listed FROM posts WHERE id = ?')
			.bind(id)
			.first<{ community_hidden: number; listed: number }>();
		expect(row).toEqual({ community_hidden: 0, listed: 1 });
	});

	it('the mod queue lists live posts only, newest first', async () => {
		const author = await createUser(env);
		const older = await post(author, cid);
		const held = await post(author, cid);
		await env.DB.prepare("UPDATE posts SET status = 'held' WHERE id = ?").bind(held).run();
		const newer = await post(author, cid);
		const res = await api('GET', '/communities/design/mod/queue', { cookie: mod.cookie });
		const ids = ((await res.data()) as { posts: { id: string }[] }).posts.map((p) => p.id);
		expect(ids).not.toContain(held);
		expect(ids.indexOf(newer)).toBeLessThan(ids.indexOf(older));
	});
});

describe('appeals, Mature and figures', () => {
	it('M8: a teen’s post can’t be marked Mature', async () => {
		const teen = await createUser(env, { ageBand: '14-17' });
		const id = await post(teen);
		const res = await act(founder, { action: 'mark_mature', target: `post:${id}` });
		expect(res.status).toBe(400);
	});

	it('L3: an automatic Track A lift tells the member', async () => {
		const member = await createUser(env);
		const res = await act(founder, {
			action: 'ban_a',
			target: `user:${member.id}`,
			rule: 'doxxing',
			evidenceSummary: 'Posted an address'
		});
		expect(res.status).toBe(201);
		const { expireTrackA } = await import('#lib/server/moderation/cases.ts');
		await expireTrackA(env, Date.now() + 4 * 86_400_000, member.id);
		await settle(env);
		const bells = await env.DB.prepare(
			"SELECT count(*) AS n FROM notifications WHERE user_id = ? AND type = 'mod_action'"
		)
			.bind(member.id)
			.first<{ n: number }>();
		// One for the ban, one for the lift.
		expect(bells?.n).toBe(2);
	});

	it('M11: the figures count decisions only, and AI-label appeals on their own line', async () => {
		const { transparencyReport } = await import('#lib/server/legal/transparency.ts');
		const now = Date.UTC(2031, 0, 15);
		const row = (actor: string | null, action: string, appeal: string | null = null, ai = 0) =>
			env.DB.prepare(
				`INSERT INTO moderation_actions (id, actor_id, target, action, reason, ai_flagged, appeal_status, created_at)
				 VALUES (?, ?, 'post:x', ?, 'r', ?, ?, ?)`
			).bind(ulid(), actor, action, ai, appeal, now);
		await env.DB.batch([
			row(founder.id, 'remove', 'overturned', 1),
			row(founder.id, 'appeal_overturned', null, 1),
			row(founder.id, 'update_controls'),
			row(null, 'ai_label', 'overturned', 1)
		]);
		const [month] = await transparencyReport(env, now);
		expect(month!.actions).toEqual({ remove: 1 });
		expect(month!.aiFlagged).toBe(1);
		expect(month!.aiOverturned).toBe(1);
		expect(month!.aiLabelAppeals).toBe(1);
		expect(month!.aiLabelsOverturned).toBe(1);
	});
});
