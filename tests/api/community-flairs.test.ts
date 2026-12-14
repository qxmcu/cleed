// Community flairs and rules (requested 14 Dec 2026): per-community post flairs (at least 2,
// required on every new community post, next to the site flair), user flairs that mods can make
// mandatory, and joining a community with rules only after ticking to accept them.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { apiClient, type Call } from '../helpers/api.ts';
import { createTestEnv, settle, type TestEnv } from '../helpers/env.ts';
import { count, createUser, joinWithRules, type Fixture } from '../helpers/fixtures.ts';

let env: TestEnv;
let dispose: () => Promise<void>;
let call: Call;
let owner: Fixture;
let member: Fixture;
let admin: Fixture;
let cid: string;

const SLUG = 'design';

beforeAll(async () => {
	({ env, dispose } = await createTestEnv());
	call = apiClient(env);
	owner = await createUser(env);
	member = await createUser(env);
	admin = await createUser(env, { role: 'admin' });
	cid = (await env.DB.prepare('SELECT id FROM communities WHERE slug = ?')
		.bind(SLUG)
		.first<{ id: string }>())!.id;
	await env.DB.prepare(
		'INSERT INTO community_mods (community_id, user_id, is_owner) VALUES (?, ?, 1)'
	)
		.bind(cid, owner.id)
		.run();
	await joinWithRules(env, call, owner.cookie, SLUG);
});
afterAll(() => dispose?.());

const mod = (body: Record<string, unknown>, cookie = owner.cookie) =>
	call('POST', `/communities/${SLUG}/mod/actions`, {
		cookie,
		body: { reason: 'Flair housekeeping', ...body }
	});

const flairs = async (kind: 'post' | 'user') =>
	(
		await env.DB.prepare(
			'SELECT id, name FROM community_flairs WHERE community_id = ? AND kind = ? ORDER BY position, id'
		)
			.bind(cid, kind)
			.all<{ id: string; name: string }>()
	).results;

describe('post flairs', () => {
	it('every community starts with the default post flairs', async () => {
		expect((await flairs('post')).map((f) => f.name)).toEqual([
			'Discussion',
			'Question',
			'Showcase',
			'Resource'
		]);
		const page = await (await call('GET', `/communities/${SLUG}`)).data();
		expect(page.postFlairs).toHaveLength(4);
		expect(page.postFlairs[0]).toMatchObject({ name: 'Discussion', color: 'ochre' });
	});

	it('a new community gets the defaults too', async () => {
		env.COMMUNITY_CREATE_OPEN = 'true';
		const res = await call('POST', '/communities', {
			cookie: admin.cookie,
			body: {
				name: 'Flair Lab',
				oneLiner: 'Testing flairs',
				category: 'programming',
				banner: { color: 'olive', motif: 'leaf' },
				rules: [],
				moderatorAgreement: true
			}
		});
		expect(res.status).toBe(201);
		const { id } = await res.data();
		expect(await count(env, 'community_flairs', "community_id = ? AND kind = 'post'", id)).toBe(4);
	});

	it('mods add, rename and delete post flairs, but never below 2', async () => {
		expect(
			(await mod({ action: 'save_flair', kind: 'post', name: 'Meta', color: 'clay' })).status
		).toBe(201);
		let list = await flairs('post');
		const meta = list.find((f) => f.name === 'Meta')!;
		expect(
			(await mod({ action: 'save_flair', id: meta.id, kind: 'post', name: 'Site meta' })).status
		).toBe(201);
		list = await flairs('post');
		expect(list.map((f) => f.name)).toContain('Site meta');
		// Delete down to two; the third delete is refused.
		for (const f of list.slice(0, 3))
			expect((await mod({ action: 'delete_flair', id: f.id })).status).toBe(201);
		list = await flairs('post');
		expect(list).toHaveLength(2);
		const refused = await mod({ action: 'delete_flair', id: list[0]!.id });
		expect(refused.status).toBe(400);
		expect(await flairs('post')).toHaveLength(2);
		// The changes land in the community modlog.
		expect(
			await count(
				env,
				'moderation_actions',
				"community_id = ? AND action IN ('community_save_flair', 'community_delete_flair')",
				cid
			)
		).toBe(5);
	});

	it('members who are not mods cannot change flairs', async () => {
		const res = await mod({ action: 'save_flair', kind: 'post', name: 'Mine' }, member.cookie);
		expect(res.status).toBe(403);
	});

	it('every new community post needs one of that community’s flairs', async () => {
		await joinWithRules(env, call, member.cookie, SLUG);
		const [first] = await flairs('post');
		const other = (await env.DB.prepare(
			"SELECT id FROM community_flairs WHERE kind = 'post' AND community_id != ? LIMIT 1"
		)
			.bind(cid)
			.first<{ id: string }>())!.id;
		const post = (over: Record<string, unknown>) =>
			call('POST', '/posts', {
				cookie: member.cookie,
				body: {
					type: 'post',
					body: 'Flair test ' + Math.random(),
					flair: 'design',
					communityId: cid,
					contentAck: true,
					...over
				}
			});
		expect((await (await post({})).data()).error.code).toBe('community_flair_required');
		expect((await (await post({ communityFlairId: other })).data()).error.code).toBe(
			'community_flair'
		);
		const ok = await post({ communityFlairId: first!.id });
		expect(ok.status).toBe(201);
		await settle(env);
		const { id } = await ok.data();
		// The community flair shows on the community feed card and the post page.
		const feed = await (await call('GET', `/communities/${SLUG}/posts?sort=new`)).data();
		expect(feed.items[0]).toMatchObject({ id, communityFlair: { id: first!.id } });
		const page = await (await call('GET', `/posts/${id}`)).data();
		expect(page.post.community.flair).toMatchObject({ id: first!.id });
	});
});

describe('rules and user flairs on joining', () => {
	it('joining a community with rules needs the tick', async () => {
		const someone = await createUser(env);
		const res = await call('POST', `/communities/${SLUG}/join`, { cookie: someone.cookie });
		expect(res.status).toBe(428);
		expect((await res.data()).error.code).toBe('rules_required');
		expect(
			await count(env, 'community_members', 'community_id = ? AND user_id = ?', cid, someone.id)
		).toBe(0);
		await joinWithRules(env, call, someone.cookie, SLUG);
		const row = await env.DB.prepare(
			'SELECT rules_accepted_at FROM community_members WHERE community_id = ? AND user_id = ?'
		)
			.bind(cid, someone.id)
			.first<{ rules_accepted_at: number }>();
		expect(row!.rules_accepted_at).toBeGreaterThan(0);
	});

	it('a community without rules needs no tick', async () => {
		const someone = await createUser(env);
		await env.DB.prepare(
			`INSERT INTO communities (id, slug, name, banner, member_count) VALUES ('C_NORULES', 'norules', 'No Rules', '{}', 0)`
		).run();
		expect(
			(await call('POST', '/communities/norules/join', { cookie: someone.cookie })).status
		).toBe(200);
	});

	it('a member who joined before accepting cannot post until they finish joining', async () => {
		const late = await createUser(env);
		await env.DB.prepare('INSERT INTO community_members (community_id, user_id) VALUES (?, ?)')
			.bind(cid, late.id)
			.run();
		let page = await (await call('GET', `/communities/${SLUG}`, { cookie: late.cookie })).data();
		expect(page.membership.needsTerms).toBe(true);
		const [first] = await flairs('post');
		const res = await call('POST', '/posts', {
			cookie: late.cookie,
			body: {
				type: 'post',
				body: 'Before accepting',
				flair: 'design',
				communityId: cid,
				communityFlairId: first!.id,
				contentAck: true
			}
		});
		expect(res.status).toBe(403);
		expect((await res.data()).error.code).toBe('community_terms');
		await joinWithRules(env, call, late.cookie, SLUG);
		page = await (await call('GET', `/communities/${SLUG}`, { cookie: late.cookie })).data();
		expect(page.membership.needsTerms).toBe(false);
	});

	it('mods add user flairs and can make one mandatory; joining then asks for one', async () => {
		// Can't make it mandatory with no user flairs to pick.
		expect((await mod({ action: 'user_flair_required', required: true })).status).toBe(400);
		await mod({ action: 'save_flair', kind: 'user', name: 'Designer', color: 'terracotta' });
		await mod({ action: 'save_flair', kind: 'user', name: 'Developer', color: 'dusty-blue' });
		expect((await mod({ action: 'user_flair_required', required: true })).status).toBe(201);
		const [designer, developer] = await flairs('user');
		const someone = await createUser(env);
		const res = await call('POST', `/communities/${SLUG}/join`, {
			cookie: someone.cookie,
			body: { acceptRules: true }
		});
		expect(res.status).toBe(428);
		expect((await res.data()).error.code).toBe('user_flair_required');
		// A post flair isn't a user flair.
		const [postFlair] = await flairs('post');
		expect(
			(
				await call('POST', `/communities/${SLUG}/join`, {
					cookie: someone.cookie,
					body: { acceptRules: true, userFlairId: postFlair!.id }
				})
			).status
		).toBe(400);
		await joinWithRules(env, call, someone.cookie, SLUG, designer!.id);
		// Members change their flair but can't clear a mandatory one.
		expect(
			(
				await call('PATCH', `/communities/${SLUG}/membership`, {
					cookie: someone.cookie,
					body: { userFlairId: developer!.id }
				})
			).status
		).toBe(200);
		expect(
			(
				await call('PATCH', `/communities/${SLUG}/membership`, {
					cookie: someone.cookie,
					body: { userFlairId: null }
				})
			).status
		).toBe(400);
		const page = await (
			await call('GET', `/communities/${SLUG}`, { cookie: someone.cookie })
		).data();
		expect(page.membership.userFlairId).toBe(developer!.id);
		expect(page.community.userFlairRequired).toBe(true);
		// The last user flair stays while one is mandatory.
		await mod({ action: 'delete_flair', id: designer!.id });
		expect((await mod({ action: 'delete_flair', id: developer!.id })).status).toBe(400);
	});

	it('members who joined without a now-mandatory flair must pick one before posting', async () => {
		const [first] = await flairs('post');
		const res = await call('POST', '/posts', {
			cookie: member.cookie,
			body: {
				type: 'post',
				body: 'No user flair yet',
				flair: 'design',
				communityId: cid,
				communityFlairId: first!.id,
				contentAck: true
			}
		});
		expect((await res.data()).error.code).toBe('community_terms');
	});

	it('shows the commenter’s user flair on comments in the community', async () => {
		const [developer] = await flairs('user');
		const [postFlair] = await flairs('post');
		const fan = await createUser(env);
		await joinWithRules(env, call, fan.cookie, SLUG, developer!.id);
		const made = await call('POST', '/posts', {
			cookie: admin.cookie,
			body: {
				type: 'post',
				body: 'Comment flair test',
				flair: 'design',
				communityId: cid,
				communityFlairId: postFlair!.id,
				contentAck: true
			}
		});
		expect(made.status, JSON.stringify(await made.data())).toBe(201);
		await settle(env);
		const postId = (await made.data()).id as string;
		const commented = await call('POST', `/posts/${postId}/comments`, {
			cookie: fan.cookie,
			body: { body: 'Nice one', contentAck: true }
		});
		expect(commented.status).toBe(201);
		await settle(env);
		const thread = await (await call('GET', `/posts/${postId}/comments`)).data();
		expect(thread.items[0].author.flair).toMatchObject({ id: developer!.id, name: 'Developer' });
		const page = await (await call('GET', `/posts/${postId}`)).data();
		expect(page.comments.items[0].author.flair).toMatchObject({ id: developer!.id });
	});
});
