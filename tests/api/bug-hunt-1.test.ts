// Bug hunt 14 Dec 2026, batch 1: Top 20, every HIGH and the Dec 13 items still present.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { apiClient, type Call } from '../helpers/api.ts';
import { createTestEnv, settle, type TestEnv } from '../helpers/env.ts';
import { createUser } from '../helpers/fixtures.ts';
import { signJob } from '#lib/server/jobs.ts';
import { ulid } from '#lib/shared/ulid.ts';
import { notify } from '#lib/server/notify/notify.ts';
import { bundle, flushOutbox } from '#lib/server/notify/flush.ts';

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

async function job(name: string) {
	return api('POST', `/jobs/${name}`, {
		headers: await signJob('jobs-secret', 'POST', `/api/jobs/${name}`, '')
	});
}
const status = async (id: string) =>
	(await env.DB.prepare('SELECT status, cooloff_until FROM users WHERE id = ?').bind(id).first<{
		status: string;
		cooloff_until: number | null;
	}>())!;

async function post(authorId: string, extra: { communityId?: string } = {}) {
	const id = ulid();
	const now = Date.now();
	await env.DB.prepare(
		`INSERT INTO posts (id, author_id, type, title, body, body_masked, body_html, body_html_masked, flair, last_activity_at, created_at, slug, community_id)
		 VALUES (?, ?, 'post', 'T', 'b', 'b', '<p>b</p>', '<p>b</p>', 'discussion', ?, ?, 't', ?)`
	)
		.bind(id, authorId, now, now, extra.communityId ?? null)
		.run();
	return id;
}

describe('cool-off ends when its time runs out (Top 20 #3, 6·H1, 7·H1)', () => {
	it('flips the member back to active on their next request', async () => {
		const u = await createUser(env, { status: 'cooloff' });
		await env.DB.prepare('UPDATE users SET cooloff_until = ? WHERE id = ?')
			.bind(Date.now() - 1000, u.id)
			.run();
		const res = await api('GET', '/me', { cookie: u.cookie });
		expect((await res.data()).me.status).toBe('active');
		expect(await status(u.id)).toEqual({ status: 'active', cooloff_until: null });
	});

	it('keeps a running cool-off', async () => {
		const u = await createUser(env, { status: 'cooloff' });
		const until = Date.now() + 3_600_000;
		await env.DB.prepare('UPDATE users SET cooloff_until = ? WHERE id = ?').bind(until, u.id).run();
		await api('GET', '/me', { cookie: u.cookie });
		expect(await status(u.id)).toEqual({ status: 'cooloff', cooloff_until: until });
	});

	it('the moderation-recheck job ends expired cool-offs for members who are away', async () => {
		const u = await createUser(env, { status: 'cooloff', session: false });
		await env.DB.prepare('UPDATE users SET cooloff_until = ? WHERE id = ?')
			.bind(Date.now() - 1000, u.id)
			.run();
		const res = await job('moderation-recheck');
		expect(res.status).toBe(200);
		expect((await res.data()).cooloffsEnded).toBeGreaterThanOrEqual(1);
		expect((await status(u.id)).status).toBe('active');
	});
});

describe('private-community comments (Top 20 #9, 5·H4)', () => {
	it('are a 404 for signed-out visitors and non-members, and readable by members', async () => {
		const owner = await createUser(env);
		const member = await createUser(env);
		const stranger = await createUser(env);
		const cid = ulid();
		await env.DB.batch([
			env.DB.prepare(
				`INSERT INTO communities (id, slug, name, owner_id, visibility) VALUES (?, ?, 'Private', ?, 'private')`
			).bind(cid, 'priv' + cid.slice(-6).toLowerCase(), owner.id),
			env.DB.prepare('INSERT INTO community_members (community_id, user_id) VALUES (?, ?)').bind(
				cid,
				member.id
			)
		]);
		const pid = await post(owner.id, { communityId: cid });
		expect((await api('GET', `/posts/${pid}/comments`)).status).toBe(404);
		expect((await api('GET', `/posts/${pid}/comments`, { cookie: stranger.cookie })).status).toBe(
			404
		);
		expect((await api('GET', `/posts/${pid}/comments`, { cookie: member.cookie })).status).toBe(
			200
		);
		// A member banned from the community loses access too (5·M17).
		await env.DB.prepare(
			"INSERT INTO community_bans (community_id, user_id, reason) VALUES (?, ?, 'spam')"
		)
			.bind(cid, member.id)
			.run();
		expect((await api('GET', `/posts/${pid}/comments`, { cookie: member.cookie })).status).toBe(
			404
		);
	});
});

describe('bookmarks (Top 20 #7, 5·H3) and undo repost (Top 20 #20)', () => {
	it('lists saved posts newest-save first and leaves out ones the viewer can no longer see', async () => {
		const me = await createUser(env);
		const author = await createUser(env);
		const a = await post(author.id);
		const b = await post(author.id);
		const gone = await post(author.id);
		for (const id of [a, gone, b])
			expect(
				(await api('POST', `/posts/${id}/bookmark`, { cookie: me.cookie, body: { on: true } }))
					.status
			).toBe(200);
		await env.DB.prepare("UPDATE posts SET status = 'removed' WHERE id = ?").bind(gone).run();
		const res = await api('GET', '/bookmarks', { cookie: me.cookie });
		expect(res.status).toBe(200);
		const ids = (await res.data()).posts.map((p: { id: string }) => p.id);
		expect(ids).toEqual([b, a]);
		expect((await api('GET', '/bookmarks')).status).toBe(401);
	});

	it('feed cards say reposted for the viewer, so the menu can undo it', async () => {
		const me = await createUser(env);
		const author = await createUser(env);
		const id = await post(author.id);
		expect(
			(await api('PUT', '/reposts', { cookie: me.cookie, body: { kind: 'post', id, on: true } }))
				.status
		).toBe(200);
		await env.DB.prepare(
			'INSERT OR IGNORE INTO follows (follower_id, followee_type, followee_id) VALUES (?, ?, ?)'
		)
			.bind(me.id, 'user', author.id)
			.run();
		const feed = await (await api('GET', '/feed?tab=latest', { cookie: me.cookie })).data();
		expect(feed.items.find((p: { id: string }) => p.id === id)?.reposted).toBe(true);
		const undo = await api('PUT', '/reposts', {
			cookie: me.cookie,
			body: { kind: 'post', id, on: false }
		});
		expect((await undo.data()).reposted).toBe(false);
	});
});

describe('sign out everywhere else (Top 20 #15, 4·H4)', () => {
	it('ends every other session and keeps this one', async () => {
		const u = await createUser(env);
		const { keyedHash, randomToken } = await import('#lib/server/keys.ts');
		const other = randomToken(32);
		await env.DB.prepare(
			'INSERT INTO sessions (id, user_id, device, last_seen, expires_at) VALUES (?, ?, ?, ?, ?)'
		)
			.bind(
				await keyedHash(env.DATA_KEY, 'session', other),
				u.id,
				'other',
				Date.now(),
				Date.now() + 86_400_000
			)
			.run();
		const res = await api('DELETE', '/me/sessions', { cookie: u.cookie });
		expect((await res.data()).signedOut).toBe(1);
		expect((await api('GET', '/me', { cookie: u.cookie })).status).toBe(200);
		expect((await api('GET', '/me', { cookie: `__Host-cleed_session=${other}` })).status).toBe(401);
	});
});

describe('pin to profile (Top 20 #20, 5·M2)', () => {
	it('puts the pinned post first on the Posts tab, once', async () => {
		const me = await createUser(env);
		const old = await post(me.id);
		await new Promise((r) => setTimeout(r, 5));
		const recent = await post(me.id);
		expect(
			(await api('PUT', `/posts/${old}/pin`, { cookie: me.cookie, body: { on: true } })).status
		).toBe(200);
		const tab = await (await api('GET', `/users/${me.handle}/posts`, { cookie: me.cookie })).data();
		expect(tab.items.map((p: { id: string; pinned: boolean }) => [p.id, p.pinned])).toEqual([
			[old, true],
			[recent, false]
		]);
		const other = await createUser(env);
		expect(
			(await api('PUT', `/posts/${old}/pin`, { cookie: other.cookie, body: { on: true } })).status
		).toBe(404);
	});
});

describe('appeals with one admin (decision 2, Dec 13 #27)', () => {
	async function decided(action: 'strike' | 'ban_a') {
		const admin = await createUser(env, { role: 'admin' });
		const author = await createUser(env);
		const id = await post(author.id);
		const res = await api('POST', '/admin/actions', {
			cookie: admin.cookie,
			body: {
				action,
				target: 'post:' + id,
				rule: action === 'ban_a' ? 'doxxing' : 'spam',
				reason: 'Fixture decision',
				evidenceSummary: 'A moderator reviewed the content.',
				remove: true
			}
		});
		expect(res.status).toBe(201);
		const { id: decision } = await res.data();
		await settle(env);
		await env.DB.prepare('INSERT INTO appeals (id, action_id, user_id, text) VALUES (?, ?, ?, ?)')
			.bind(ulid(), decision, author.id, 'Please look again')
			.run();
		return { admin, decision: decision as string };
	}

	it('refuses a self-review without a 30-character justification', async () => {
		const { admin, decision } = await decided('strike');
		const short = await api('POST', '/admin/appeals/resolve', {
			cookie: admin.cookie,
			body: { decision, outcome: 'upheld', reason: 'Upheld', justification: 'too short' }
		});
		expect(short.status).toBe(400);
	});

	it('accepts a justified self-review and marks it in the public modlog', async () => {
		const { admin, decision } = await decided('strike');
		const res = await api('POST', '/admin/appeals/resolve', {
			cookie: admin.cookie,
			body: {
				decision,
				outcome: 'upheld',
				reason: 'Upheld',
				justification: 'The links were the same affiliate spam posted in five places.'
			}
		});
		expect(res.status).toBe(200);
		const row = await env.DB.prepare(
			"SELECT self_review, reason FROM moderation_actions WHERE action = 'appeal_upheld' AND target = (SELECT target FROM moderation_actions WHERE id = ?)"
		)
			.bind(decision)
			.first<{ self_review: number; reason: string }>();
		expect(row?.self_review).toBe(1);
		expect(row?.reason).toContain('affiliate spam');
	});

	it('an upheld Track A ban appeal confirms the ban so the 72-hour auto-lift leaves it', async () => {
		const { admin, decision } = await decided('ban_a');
		const res = await api('POST', '/admin/appeals/resolve', {
			cookie: admin.cookie,
			body: {
				decision,
				outcome: 'upheld',
				reason: 'Upheld',
				justification: 'The post published a private home address and phone number.'
			}
		});
		expect(res.status).toBe(200);
		const c = await env.DB.prepare(
			'SELECT confirmed_at, lifted_at FROM moderation_cases WHERE id = ?'
		)
			.bind(decision)
			.first<{ confirmed_at: number | null; lifted_at: number | null }>();
		expect(c?.confirmed_at).not.toBeNull();
		expect(c?.lifted_at).toBeNull();
	});
});

describe('community mods can’t take over a community (Top 20 #19, 6·M4, M6, M7)', () => {
	async function club() {
		const owner = await createUser(env);
		const mod = await createUser(env);
		const mod2 = await createUser(env);
		const id = ulid();
		const slug = 'club' + id.slice(-8).toLowerCase();
		await env.DB.batch([
			env.DB.prepare('INSERT INTO communities (id, slug, name, owner_id) VALUES (?, ?, ?, ?)').bind(
				id,
				slug,
				'Club',
				owner.id
			),
			env.DB.prepare(
				'INSERT INTO community_mods (community_id, user_id, is_owner) VALUES (?, ?, 1), (?, ?, 0), (?, ?, 0)'
			).bind(id, owner.id, id, mod.id, id, mod2.id)
		]);
		const act = (who: { cookie: string }, body: Record<string, unknown>) =>
			api('POST', `/communities/${slug}/mod/actions`, {
				cookie: who.cookie,
				body: { reason: 'test', ...body }
			});
		return { id, slug, owner, mod, mod2, act };
	}

	it('a mod can’t ban the owner or another mod; the owner can ban a mod', async () => {
		const { owner, mod, mod2, act } = await club();
		expect((await act(mod, { action: 'ban', handle: owner.handle })).status).toBe(403);
		expect((await act(mod, { action: 'ban', handle: mod2.handle })).status).toBe(403);
		expect((await act(owner, { action: 'ban', handle: mod2.handle })).status).toBe(201);
	});

	it('a mod can’t unlock a thread an admin locked', async () => {
		const { id, mod, act } = await club();
		const admin = await createUser(env, { role: 'admin' });
		const author = await createUser(env);
		const postId = await post(author.id, { communityId: id });
		const lock = await api('POST', '/admin/actions', {
			cookie: admin.cookie,
			body: { action: 'lock', target: 'post:' + postId, reason: 'Heated thread' }
		});
		expect(lock.status).toBe(201);
		await settle(env);
		expect((await act(mod, { action: 'unlock', target: 'post:' + postId })).status).toBe(403);
		expect((await act(mod, { action: 'lock', target: 'post:' + postId })).status).toBe(201);
	});

	it('only the owner archives, and nobody but an admin lifts an admin archive', async () => {
		const { id, owner, mod, act } = await club();
		const settings = { action: 'settings', description: 'd', flairs: [] };
		await act(mod, { ...settings, archived: true });
		const archived = async () =>
			(await env.DB.prepare('SELECT archived FROM communities WHERE id = ?')
				.bind(id)
				.first<{ archived: number }>())!.archived;
		expect(await archived()).toBe(0);
		const admin = await createUser(env, { role: 'admin' });
		const removed = await api('PATCH', `/admin/communities/${id}`, {
			cookie: admin.cookie,
			body: { operation: 'remove_community', reason: 'Spam community' }
		});
		expect(removed.status).toBeLessThan(300);
		expect(await archived()).toBe(1);
		await act(owner, { ...settings, archived: false });
		expect(await archived()).toBe(1);
	});
});

describe('posts: Dec 13 items (#6, #7, #13, #14, #16, N2)', () => {
	const discussion = (body: string, extra: Record<string, unknown> = {}) => ({
		type: 'discussion',
		title: 'A question',
		body,
		flair: 'discussion',
		contentAck: true,
		...extra
	});

	it('a discussion linking 11+ posts saves instead of failing (#16)', async () => {
		const u = await createUser(env);
		const links = Array.from({ length: 12 }, () => `https://cleed.fyi/p/${ulid()}`).join(' ');
		const res = await api('POST', '/posts', { cookie: u.cookie, body: discussion('See ' + links) });
		expect(res.status).toBe(201);
		await settle(env);
	});

	it('switching an edit to Show & Tell respects the 48-hour cooldown (#13)', async () => {
		const u = await createUser(env);
		const first = await api('POST', '/posts', {
			cookie: u.cookie,
			body: {
				type: 'post',
				title: 'Mine',
				body: 'Look at this thing I made.',
				flair: 'show_and_tell',
				contentAck: true
			}
		});
		expect(first.status).toBe(201);
		const other = await api('POST', '/posts', {
			cookie: u.cookie,
			body: {
				type: 'post',
				title: 'Q',
				body: 'An ordinary question here.',
				flair: 'ask',
				contentAck: true
			}
		});
		const { id } = await other.data();
		const edit = await api('PATCH', `/posts/${id}`, {
			cookie: u.cookie,
			body: { type: 'post', title: 'Q', body: 'An ordinary question here.', flair: 'show_and_tell' }
		});
		expect(edit.status).toBe(429);
		await settle(env);
	});

	it('changing the link clears the old preview (#14)', async () => {
		const u = await createUser(env);
		const created = await api('POST', '/posts', {
			cookie: u.cookie,
			body: {
				type: 'post',
				title: 'L',
				body: 'A link post body.',
				flair: 'ask',
				link: 'https://example.com/a',
				contentAck: true
			}
		});
		const { id } = await created.data();
		await settle(env);
		await env.DB.prepare('UPDATE posts SET link_meta = ? WHERE id = ?')
			.bind('{"title":"Old"}', id)
			.run();
		const edit = await api('PATCH', `/posts/${id}`, {
			cookie: u.cookie,
			body: {
				type: 'post',
				title: 'L',
				body: 'A link post body.',
				flair: 'ask',
				link: 'https://example.com/b'
			}
		});
		expect(edit.status).toBe(200);
		const row = await env.DB.prepare('SELECT link_meta FROM posts WHERE id = ?')
			.bind(id)
			.first<{ link_meta: string | null }>();
		expect(row?.link_meta ?? null).not.toBe('{"title":"Old"}');
		await settle(env);
	});

	it('approving a held build counts it and runs the go-live work (#6); deleting frees the queue (#7, N2)', async () => {
		const member = await createUser(env);
		const admin = await createUser(env, { role: 'admin' });
		const build = {
			type: 'build',
			body: 'What it does and how.',
			flair: 'show_and_tell',
			contentAck: true,
			build: { name: 'Gizmo', oneLiner: 'Does things', status: 'wip', links: {}, stack: [] }
		};
		const created = await api('POST', '/posts', { cookie: member.cookie, body: build });
		expect(created.status).toBe(201);
		const { id, status: first } = await created.data();
		expect(first).toBe('held');
		await settle(env);
		const count = async () =>
			(await env.DB.prepare('SELECT build_count FROM users WHERE id = ?')
				.bind(member.id)
				.first<{ build_count: number }>())!.build_count;
		expect(await count()).toBe(0);
		const ok = await api('POST', '/admin/actions', {
			cookie: admin.cookie,
			body: { action: 'approve', target: 'post:' + id, reason: 'Looks good' }
		});
		expect(ok.status).toBe(201);
		await settle(env);
		expect(await count()).toBe(1);

		const second = await createUser(env);
		const held = await api('POST', '/posts', { cookie: second.cookie, body: build });
		const { id: heldId } = await held.data();
		await settle(env);
		expect((await api('DELETE', `/posts/${heldId}`, { cookie: second.cookie })).status).toBe(200);
		const again = await api('POST', '/posts', {
			cookie: second.cookie,
			body: { ...build, build: { ...build.build, name: 'Gizmo 2' } }
		});
		expect(again.status).toBe(201);
		await settle(env);
	});
});

describe('notifications: Dec 13 items (#8, #9, #26, N1)', () => {
	it('a muted member doesn’t ring the bell (#9)', async () => {
		const a = await createUser(env);
		const b = await createUser(env);
		await env.DB.prepare("INSERT INTO mutes (user_id, muted_id, kind) VALUES (?, ?, 'mute')")
			.bind(a.id, b.id)
			.run();
		await notify(env, {
			userId: a.id,
			type: 'follow',
			actorId: b.id,
			target: 'user:' + b.handle,
			text: 'x',
			url: '/'
		});
		const n = await env.DB.prepare('SELECT count(*) AS n FROM notifications WHERE user_id = ?')
			.bind(a.id)
			.first<{ n: number }>();
		expect(n?.n).toBe(0);
	});

	it('two flushes at once handle each outbox row once (#8)', async () => {
		const u = await createUser(env);
		await env.DB.prepare(
			"INSERT INTO notify_outbox (id, user_id, channel, payload, send_after) VALUES (?, ?, 'telegram', ?, 0)"
		)
			.bind(ulid(), u.id, JSON.stringify({ type: 'reply', text: 'x', url: '/', group: null }))
			.run();
		const [one, two] = await Promise.all([
			flushOutbox(env, { userId: u.id }),
			flushOutbox(env, { userId: u.id })
		]);
		expect(one.dropped + two.dropped + one.sent + two.sent).toBe(1);
	});

	it('a bundle of items for different pages opens the notifications list (N1)', () => {
		const b = bundle([
			{ type: 'mention', text: 'a', url: '/p/1', group: null },
			{ type: 'mention', text: 'b', url: '/p/2', group: null }
		]);
		expect(b.url).toBe('/notifications');
	});
});

describe('comments: Dec 13 items (#17, #18)', () => {
	it('deleting a comment lowers the post’s comment count once (#17)', async () => {
		const u = await createUser(env);
		const postId = await post(u.id);
		const made = await api('POST', `/posts/${postId}/comments`, {
			cookie: u.cookie,
			body: { body: 'A first comment.', contentAck: true }
		});
		expect(made.status).toBe(201);
		const { id } = await made.data();
		const count = async () =>
			(await env.DB.prepare('SELECT comment_count FROM posts WHERE id = ?')
				.bind(postId)
				.first<{ comment_count: number }>())!.comment_count;
		expect(await count()).toBe(1);
		expect((await api('DELETE', `/comments/${id}`, { cookie: u.cookie })).status).toBe(200);
		expect(await count()).toBe(0);
		await settle(env);
	});

	it('a busy reply thread doesn’t push other threads’ replies off the page (#18)', async () => {
		const u = await createUser(env);
		const postId = await post(u.id);
		const now = Date.now();
		const insert = (id: string, parent: string | null, depth: number, at: number) =>
			env.DB.prepare(
				`INSERT INTO comments (id, post_id, parent_id, author_id, body, body_masked, body_html, body_html_masked, depth, status, created_at)
				 VALUES (?, ?, ?, ?, 'r', 'r', '<p>r</p>', '<p>r</p>', ?, 'live', ?)`
			).bind(id, postId, parent, u.id, depth, at);
		const a = ulid();
		const b = ulid();
		const rows = [insert(a, null, 0, now), insert(b, null, 0, now + 1)];
		for (let i = 0; i < 120; i++) rows.push(insert(ulid(), a, 1, now + 10 + i));
		const late = ulid();
		rows.push(insert(late, b, 1, now + 1000));
		await env.DB.batch(rows);
		const res = await api('GET', `/posts/${postId}/comments?sort=oldest`, { cookie: u.cookie });
		const { items } = await res.data();
		const first = items.find((c: { id: string }) => c.id === a);
		const second = items.find((c: { id: string }) => c.id === b);
		expect(second.replies.map((r: { id: string }) => r.id)).toContain(late);
		expect(first.hasMore).toBe(true);
	});
});

describe('account: cancel deletion and unlink (Top 20 #14, 4·H5, Dec 13 #22)', () => {
	it('cancel deletion keeps a running suspension', async () => {
		const u = await createUser(env, { status: 'deleting' });
		await env.DB.prepare(
			"UPDATE users SET status_before_delete = 'cooloff', cooloff_until = ?, deletion_requested_at = ? WHERE id = ?"
		)
			.bind(Date.now() + 86_400_000, Date.now(), u.id)
			.run();
		const res = await api('POST', '/me/delete/cancel', { cookie: u.cookie, body: {} });
		expect(res.status).toBe(200);
		expect((await res.data()).status).toBe('cooloff');
		expect((await status(u.id)).status).toBe('cooloff');
	});

	it('cancel deletion keeps a teen waiting for a parent', async () => {
		const u = await createUser(env, { status: 'deleting', ageBand: '14-17' });
		await env.DB.prepare("UPDATE users SET status_before_delete = 'awaiting_parent' WHERE id = ?")
			.bind(u.id)
			.run();
		await api('POST', '/me/delete/cancel', { cookie: u.cookie, body: {} });
		expect((await status(u.id)).status).toBe('awaiting_parent');
	});

	it('two unlinks at once leave at least one sign-in method', async () => {
		const u = await createUser(env);
		await env.DB.prepare('DELETE FROM identities WHERE user_id = ?').bind(u.id).run();
		const a = ulid();
		const b = ulid();
		await env.DB.batch(
			[
				[a, 'github', '1' + a],
				[b, 'gitlab', '2' + b]
			].map(([id, provider, pid]) =>
				env.DB.prepare(
					'INSERT INTO identities (id, user_id, provider, provider_user_id, linked_at) VALUES (?, ?, ?, ?, 0)'
				).bind(id, u.id, provider, pid)
			)
		);
		await Promise.all([
			api('DELETE', `/me/identities/${a}`, { cookie: u.cookie }),
			api('DELETE', `/me/identities/${b}`, { cookie: u.cookie })
		]);
		await settle(env);
		const left = await env.DB.prepare('SELECT count(*) AS n FROM identities WHERE user_id = ?')
			.bind(u.id)
			.first<{ n: number }>();
		expect(left?.n).toBe(1);
	});
});
