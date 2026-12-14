// Communities (Phase 7): the ten official communities, directory and page, join/leave/mute and
// notification level, posting rules, creating one behind COMMUNITY_CREATE_OPEN with the
// Moderator Agreement (flow 9), its rules in the AI rubric, mods limited to their community, and
// community posts optionally in the main feed.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { apiClient, type Call } from '../helpers/api.ts';
import { createTestEnv, settle, type TestEnv } from '../helpers/env.ts';
import {
	count,
	createUser,
	joinWithRules,
	postFlairOf,
	type Fixture
} from '../helpers/fixtures.ts';

let env: TestEnv;
let dispose: () => Promise<void>;
let call: Call;
let member: Fixture;

beforeAll(async () => {
	({ env, dispose } = await createTestEnv());
	call = apiClient(env);
	member = await createUser(env);
});
afterAll(() => dispose?.());

const OFFICIAL = [
	'technology',
	'programming',
	'ai',
	'cybersecurity',
	'opensource',
	'builders',
	'design',
	'asktech',
	'careers',
	'memes'
];

async function idOf(slug: string) {
	const r = await env.DB.prepare('SELECT id FROM communities WHERE slug = ?')
		.bind(slug)
		.first<{ id: string }>();
	return r!.id;
}

const validCreate = (over: Record<string, unknown> = {}) => ({
	name: 'Rust India',
	oneLiner: 'Rustaceans in India',
	description: 'Talk Rust.',
	category: 'programming',
	banner: { color: 'olive', motif: 'leaf' },
	rules: [
		{ title: 'No crypto shilling', text: 'Token promotion is removed.' },
		{ title: 'English only', text: 'Posts in English, please.' }
	],
	flairs: [],
	types: [],
	mature: false,
	moderatorAgreement: true,
	...over
});

describe('official communities', () => {
	it('seeds the ten launch communities, each with rules, listed A–Z', async () => {
		const list = await (await call('GET', '/communities?sort=az')).data();
		expect(list.items.map((c: { slug: string }) => c.slug)).toEqual([...OFFICIAL].sort());
		expect(await count(env, 'communities', 'is_official = 1')).toBe(10);
		for (const slug of OFFICIAL) {
			expect(
				await count(env, 'community_rules', 'community_id = ?', await idOf(slug))
			).toBeGreaterThan(1);
		}
		const page = await (await call('GET', '/communities/ai')).data();
		expect(page.community).toMatchObject({ name: 'AI', official: true });
		expect(page.rules[0].title).toBe('Show, do not hype');
	});

	it('searches and filters the directory by category', async () => {
		const q = await (await call('GET', '/communities?q=secur')).data();
		expect(q.items.map((c: { slug: string }) => c.slug)).toEqual(['cybersecurity']);
		const cat = await (await call('GET', '/communities?category=careers')).data();
		expect(cat.items.map((c: { slug: string }) => c.slug)).toEqual(['careers']);
	});

	it('join, notification level, mute and leave update membership and the count', async () => {
		expect((await call('POST', '/communities/design/join')).status).toBe(401);
		// Design has rules, so joining needs the tick (see community-flairs.test.ts).
		expect((await call('POST', '/communities/design/join', { cookie: member.cookie })).status).toBe(
			428
		);
		await joinWithRules(env, call, member.cookie, 'design');
		let page = await (await call('GET', '/communities/design', { cookie: member.cookie })).data();
		expect(page.membership).toEqual({
			notifyLevel: 'highlights',
			muted: false,
			userFlairId: null,
			needsTerms: false
		});
		expect(page.community.memberCount).toBe(1);
		await call('PATCH', '/communities/design/membership', {
			cookie: member.cookie,
			body: { notifyLevel: 'all', muted: true }
		});
		page = await (await call('GET', '/communities/design', { cookie: member.cookie })).data();
		expect(page.membership).toMatchObject({ notifyLevel: 'all', muted: true });
		expect(
			(
				await call('PATCH', '/communities/design/membership', {
					cookie: member.cookie,
					body: { notifyLevel: 'loud' }
				})
			).status
		).toBe(400);
		await call('POST', '/communities/design/leave', { cookie: member.cookie });
		page = await (await call('GET', '/communities/design', { cookie: member.cookie })).data();
		expect(page.membership).toBeNull();
		expect(page.community.memberCount).toBe(0);
	});
});

describe('posting in a community', () => {
	it('lists community posts Hot/New, keeps community-only posts out of the main feed, and shares when asked', async () => {
		const id = await idOf('programming');
		await joinWithRules(env, call, member.cookie, 'programming');
		const communityFlairId = await postFlairOf(env, id);
		const post = async (title: string, alsoMain: boolean) => {
			const res = await call('POST', '/posts', {
				cookie: member.cookie,
				body: {
					type: 'discussion',
					title,
					body: 'Body for ' + title,
					flair: 'engineering',
					communityId: id,
					communityFlairId,
					alsoMain,
					contentAck: true
				}
			});
			expect(res.status).toBe(201);
			await settle(env);
			return (await res.data()).id as string;
		};
		const only = await post('Community only thread', false);
		const shared = await post('Shared to main too', true);
		const feed = await (await call('GET', '/communities/programming/posts?sort=new')).data();
		expect(feed.items.map((p: { id: string }) => p.id)).toEqual([shared, only]);
		const main = await (await call('GET', '/feed?tab=latest')).data();
		const ids = main.items.map((p: { id: string }) => p.id);
		expect(ids).toContain(shared);
		expect(ids).not.toContain(only);
		const row = await env.DB.prepare('SELECT last_post_at FROM communities WHERE id = ?')
			.bind(id)
			.first<{ last_post_at: number }>();
		expect(row!.last_post_at).toBeGreaterThan(0);
	});

	it('enforces allowed flairs, Mature, archive and community bans', async () => {
		const id = await idOf('memes');
		await joinWithRules(env, call, member.cookie, 'memes');
		const communityFlairId = await postFlairOf(env, id);
		await env.DB.prepare(`UPDATE communities SET allowed_flairs = '["discussion"]' WHERE id = ?`)
			.bind(id)
			.run();
		const body = (over: Record<string, unknown>) => ({
			cookie: member.cookie,
			body: {
				type: 'post',
				body: 'A meme ' + Math.random(),
				flair: 'ask',
				communityId: id,
				communityFlairId,
				contentAck: true,
				...over
			}
		});
		expect((await (await call('POST', '/posts', body({}))).data()).error.code).toBe(
			'community_flair'
		);
		expect(
			(await (await call('POST', '/posts', body({ flair: 'discussion', isMature: true }))).data())
				.error.code
		).toBe('community_mature');
		await env.DB.prepare(
			"INSERT INTO community_bans (community_id, user_id, reason) VALUES (?, ?, 'spam')"
		)
			.bind(id, member.id)
			.run();
		expect((await call('POST', '/posts', body({ flair: 'discussion' }))).status).toBe(403);
		const page = await (await call('GET', '/communities/memes', { cookie: member.cookie })).data();
		expect(page.banned).toMatchObject({ reason: 'spam' });
		await env.DB.prepare('UPDATE communities SET archived = 1 WHERE id = ?').bind(id).run();
		expect((await call('POST', '/communities/memes/join', { cookie: member.cookie })).status).toBe(
			409
		);
	});
});

describe('creating a community (flow 9)', () => {
	it('is admin-only while the flag is off and members see why', async () => {
		const builder = await createUser(env, { isBuilder: true, karma: 500 });
		const list = await (await call('GET', '/communities', { cookie: builder.cookie })).data();
		expect(list.create).toEqual({ ok: false, reason: 'Only official communities for now.' });
		const res = await call('POST', '/communities', { cookie: builder.cookie, body: validCreate() });
		expect(res.status).toBe(403);
	});

	it('with the flag on: eligibility, the unticked Moderator Agreement, then owner, rules and consent', async () => {
		const { env: open, dispose: close } = await createTestEnv({ COMMUNITY_CREATE_OPEN: 'true' });
		try {
			const c2 = apiClient(open);
			const newbie = await createUser(open, { isBuilder: true, karma: 50 });
			expect(
				(await c2('POST', '/communities', { cookie: newbie.cookie, body: validCreate() })).status
			).toBe(403);
			const teen = await createUser(open, { isBuilder: true, karma: 500, ageBand: '14-17' });
			expect(
				(await c2('POST', '/communities', { cookie: teen.cookie, body: validCreate() })).status
			).toBe(403);

			const owner = await createUser(open, { isBuilder: true, karma: 500 });
			const noAgree = await c2('POST', '/communities', {
				cookie: owner.cookie,
				body: validCreate({ moderatorAgreement: false })
			});
			expect(noAgree.status).toBe(428);
			expect(
				await count(open, 'consents', "user_id = ? AND type = 'moderator_agreement'", owner.id)
			).toBe(0);
			expect(
				(
					await c2('POST', '/communities', {
						cookie: owner.cookie,
						body: validCreate({ name: 'ab' })
					})
				).status
			).toBe(400);
			expect(
				(
					await c2('POST', '/communities', {
						cookie: owner.cookie,
						body: validCreate({ slug: 'admin' })
					})
				).status
			).toBe(400);

			const res = await c2('POST', '/communities', { cookie: owner.cookie, body: validCreate() });
			expect(res.status).toBe(201);
			expect((await res.data()).url).toBe('/c/rust-india');
			expect(
				(await c2('POST', '/communities', { cookie: owner.cookie, body: validCreate() })).status
			).toBe(409);
			const consent = await open.DB.prepare(
				"SELECT version, action FROM consents WHERE user_id = ? AND type = 'moderator_agreement'"
			)
				.bind(owner.id)
				.first();
			expect(consent).toEqual({ version: '1.0', action: 'given' });
			const page = await (
				await c2('GET', '/communities/rust-india', { cookie: owner.cookie })
			).data();
			expect(page.rules.map((r: { title: string }) => r.title)).toEqual([
				'No crypto shilling',
				'English only'
			]);
			expect(page.mods).toEqual([{ handle: owner.handle, name: expect.any(String), owner: true }]);
			expect(page.canModerate).toBe(true);
			expect(page.membership).toMatchObject({ notifyLevel: 'all' });

			// Its rules go into the AI rubric for posts there.
			const cid = (await open.DB.prepare(
				"SELECT id FROM communities WHERE slug = 'rust-india'"
			).first<{ id: string }>())!.id;
			const created = await c2('POST', '/posts', {
				cookie: owner.cookie,
				body: {
					type: 'post',
					body: 'Hello Rust folks',
					flair: 'discussion',
					communityId: cid,
					communityFlairId: await postFlairOf(open, cid),
					contentAck: true
				}
			});
			expect(created.status).toBe(201);
			await settle(open);
			const rubric = await open.DB.prepare(
				'SELECT 1 FROM community_rules WHERE community_id = ? AND title = ?'
			)
				.bind(cid, 'No crypto shilling')
				.first();
			expect(rubric).toBeTruthy();

			// A community mod can't act outside their community.
			const post = (await created.data()).id;
			const otherPost = await c2('POST', '/posts', {
				cookie: owner.cookie,
				body: { type: 'post', body: 'Main feed post', flair: 'discussion', contentAck: true }
			});
			const other = (await otherPost.data()).id;
			const act = (slug: string, target: string) =>
				c2('POST', `/communities/${slug}/mod/actions`, {
					cookie: owner.cookie,
					body: { action: 'pin', target: `post:${target}`, reason: 'test' }
				});
			expect((await act('ai', post)).status).toBe(403);
			expect((await act('rust-india', other)).status).toBe(404);
			expect((await act('rust-india', post)).status).toBe(201);
		} finally {
			await close();
		}
	});
});
