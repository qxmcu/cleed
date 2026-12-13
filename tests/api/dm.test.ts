// Direct messages: the request flow, chat features, encryption at rest, the teen rules,
// Trusted colleagues (teen invite, parent approval for adults, silent removal), reports with
// context, blocks, and moderator access only through a report, logged without content.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { apiClient, type Call } from '../helpers/api.ts';
import { createTestEnv, settle, type TestEnv } from '../helpers/env.ts';
import { count, createUser, type Fixture } from '../helpers/fixtures.ts';
import { encrypt } from '#lib/server/crypto.ts';
import { ulid } from '#lib/shared/ulid.ts';
import { groomingSignals } from '#lib/server/dm/safety.ts';
import { TEEN_SAFETY_NOTICE } from '#lib/shared/dm.ts';
import type { RoomEvent } from '../../workers/dm/room.ts';

let env: TestEnv;
let dispose: () => Promise<void>;
let call: Call;
const published: { room: string; event: RoomEvent }[] = [];
const kicked: string[] = [];

beforeAll(async () => {
	// A fake relay namespace records what the Worker would send to open sockets.
	const DM_ROOM = {
		idFromName: (name: string) => name,
		get: (name: string) => ({
			publish: async (event: RoomEvent) => {
				published.push({ room: name, event });
				return 1;
			},
			kick: async () => {
				kicked.push(name);
			},
			ticket: async () => {}
		})
	};
	({ env, dispose } = await createTestEnv({
		DM_ROOM: DM_ROOM as unknown as Env['DM_ROOM'],
		DM_SOCKET_ORIGIN: 'ws://localhost:8790'
	}));
	call = apiClient(env);
});
afterAll(() => dispose?.());

async function member(opts: Parameters<typeof createUser>[1] = {}, terms = true) {
	const u = await createUser(env, opts);
	if (terms)
		expect(
			(await call('POST', '/dm/terms', { cookie: u.cookie, body: { agree: true } })).status
		).toBe(201);
	return u;
}
const send = (from: Fixture, conversation: string, text: string, extra = {}) =>
	call('POST', `/dm/${conversation}/messages`, { cookie: from.cookie, body: { text, ...extra } });
const start = (from: Fixture, to: Fixture, text = 'Hi, I liked your build!') =>
	call('POST', '/dm', { cookie: from.cookie, body: { to: to.handle, text } });
async function follow(a: Fixture, b: Fixture) {
	await call('POST', '/follow', { cookie: a.cookie, body: { type: 'user', id: b.id } });
}
async function parentFor(teen: Fixture, email = 'parent@example.com') {
	await env.DB.prepare(
		`INSERT INTO parent_consent_requests (id, teen_user_id, parent_email_enc, token_hash, expires_at, used_at, outcome)
		 VALUES (?, ?, ?, ?, ?, ?, 'approved')`
	)
		.bind(
			ulid(),
			teen.id,
			await encrypt(email, env.DATA_KEY),
			'h-' + teen.id,
			Date.now() + 1e9,
			Date.now()
		)
		.run();
}
const lastEmail = () =>
	env.DB.prepare(
		'SELECT template, body FROM email_outbox ORDER BY created_at DESC, id DESC LIMIT 1'
	).first<{
		template: string;
		body: string;
	}>();

describe('checkpoint', () => {
	it('needs the DM consent (unticked by default) before the first message, recorded with its version', async () => {
		const a = await member({}, false);
		const b = await member();
		const res = await start(a, b);
		expect(res.status).toBe(428);
		expect((await res.data()).error.code).toBe('dm_terms_required');
		expect((await call('POST', '/dm/terms', { cookie: a.cookie, body: {} })).status).toBe(400);
		expect(
			(await call('POST', '/dm/terms', { cookie: a.cookie, body: { agree: true } })).status
		).toBe(201);
		expect(
			await count(env, 'consents', "user_id = ? AND type = 'dm_terms' AND version = '1.0'", a.id)
		).toBe(1);
		expect((await start(a, b)).status).toBe(201);
	});
});

describe('requests', () => {
	it('a first message is a request: the receiver sees only it until they accept', async () => {
		const a = await member();
		const b = await member();
		const { id } = await (await start(a, b, 'Hello there')).data();
		// The sender can't add more until it's accepted.
		expect((await send(a, id, 'Anyone?')).status).toBe(409);
		const requests = await (await call('GET', '/dm?folder=requests', { cookie: b.cookie })).data();
		expect(requests.items).toHaveLength(1);
		expect(requests.items[0].preview).toBe('Hello there');
		expect((await (await call('GET', '/dm', { cookie: b.cookie })).data()).items).toHaveLength(0);
		const unread = await (await call('GET', '/dm/unread', { cookie: b.cookie })).data();
		expect(unread).toEqual({ chats: 0, requests: 1 });
		// The receiver can't reply before accepting.
		expect((await send(b, id, 'Hi')).status).toBe(409);
		expect((await call('POST', `/dm/${id}/accept`, { cookie: b.cookie })).status).toBe(200);
		expect((await send(b, id, 'Hi back')).status).toBe(201);
		expect((await send(a, id, 'Great')).status).toBe(201);
		const chats = await (await call('GET', '/dm', { cookie: b.cookie })).data();
		expect(chats.items[0].preview).toBe('Great');
	});

	it('declining is silent: the sender still sees it waiting', async () => {
		const a = await member();
		const b = await member();
		const { id } = await (await start(a, b)).data();
		await call('POST', `/dm/${id}/decline`, { cookie: b.cookie });
		const view = await (await call('GET', `/dm/${id}`, { cookie: a.cookie })).data();
		expect(view.conversation.waitingOnThem).toBe(true);
		expect(
			(await (await call('GET', '/dm?folder=requests', { cookie: b.cookie })).data()).items
		).toHaveLength(0);
	});

	it('allows at most 5 requests a day', async () => {
		const a = await member();
		for (let i = 0; i < 5; i++) expect((await start(a, await member())).status).toBe(201);
		const res = await start(a, await member());
		expect(res.status).toBe(429);
		expect((await res.data()).error.code).toBe('dm_request_limit');
	});

	it('a new account’s first message gets a spam check', async () => {
		const { moderationProviders, deterministicModerationProvider } =
			await import('#lib/server/moderation/provider.ts');
		moderationProviders.set(
			env,
			deterministicModerationProvider({ 'cheap followers': { spam: true } })
		);
		const a = await member({ createdAt: Date.now() - 86_400_000 });
		const res = await start(a, await member(), 'Buy cheap followers now');
		expect(res.status).toBe(400);
		expect((await res.data()).error.code).toBe('dm_spam');
		moderationProviders.delete(env);
	});
});

describe('chat', () => {
	let a: Fixture;
	let b: Fixture;
	let id: string;
	beforeAll(async () => {
		a = await member();
		b = await member({ prefs: { swearMask: false } });
		({ id } = await (await start(a, b, 'first')).data());
		await call('POST', `/dm/${id}/accept`, { cookie: b.cookie });
	});

	it('stores text encrypted and sends a relay ping, never the text', async () => {
		published.length = 0;
		const m = await (await send(a, id, 'a secret plan')).data();
		const row = await env.DB.prepare('SELECT body_enc FROM dm_messages WHERE id = ?')
			.bind(m.id)
			.first<{ body_enc: string }>();
		expect(row!.body_enc.startsWith('v1.')).toBe(true);
		expect(row!.body_enc).not.toContain('secret');
		await settle(env);
		expect(published.some((p) => p.room === id && p.event.t === 'changed')).toBe(true);
		expect(JSON.stringify(published)).not.toContain('secret');
	});

	it('reply-to, reactions, edit within 10 minutes, and changes since a version', async () => {
		const first = await (await send(a, id, 'question?')).data();
		const view = await (await call('GET', `/dm/${id}`, { cookie: b.cookie })).data();
		const v = view.conversation.version;
		const reply = await (await send(b, id, 'answer', { replyTo: first.id })).data();
		expect(reply.replyTo).toMatchObject({ id: first.id, text: 'question?' });
		expect(
			(
				await call('PUT', `/dm/messages/${first.id}/reaction`, {
					cookie: b.cookie,
					body: { emoji: '👍' }
				})
			).status
		).toBe(200);
		expect(
			(
				await call('PUT', `/dm/messages/${first.id}/reaction`, {
					cookie: b.cookie,
					body: { emoji: 'x' }
				})
			).status
		).toBe(400);
		expect(
			(
				await call('PATCH', `/dm/messages/${first.id}`, {
					cookie: a.cookie,
					body: { text: 'question, edited?' }
				})
			).status
		).toBe(200);
		expect(
			(
				await call('PATCH', `/dm/messages/${first.id}`, {
					cookie: b.cookie,
					body: { text: 'nope' }
				})
			).status
		).toBe(403);
		const changed = await (
			await call('GET', `/dm/${id}/changes?v=${v}`, { cookie: a.cookie })
		).data();
		const edited = changed.messages.find((m: { id: string }) => m.id === first.id);
		expect(edited).toMatchObject({
			text: 'question, edited?',
			edited: true,
			reactions: [{ emoji: '👍', count: 1, mine: false }]
		});
		expect(changed.messages.some((m: { id: string }) => m.id === reply.id)).toBe(true);
	});

	it('edits close after 10 minutes', async () => {
		const m = await (await send(a, id, 'old')).data();
		await env.DB.prepare('UPDATE dm_messages SET created_at = ? WHERE id = ?')
			.bind(Date.now() - 11 * 60_000, m.id)
			.run();
		const res = await call('PATCH', `/dm/messages/${m.id}`, {
			cookie: a.cookie,
			body: { text: 'new' }
		});
		expect((await res.data()).error.code).toBe('dm_edit_window');
	});

	it('delete for me hides it only for me; delete for both clears the text', async () => {
		const one = await (await send(a, id, 'hide me')).data();
		const two = await (await send(a, id, 'unsend me')).data();
		await call('DELETE', `/dm/messages/${one.id}?scope=me`, { cookie: b.cookie });
		expect(
			(await call('DELETE', `/dm/messages/${two.id}?scope=all`, { cookie: b.cookie })).status
		).toBe(403);
		await call('DELETE', `/dm/messages/${two.id}?scope=all`, { cookie: a.cookie });
		const forB = (await (await call('GET', `/dm/${id}`, { cookie: b.cookie })).data()).messages;
		expect(forB.some((m: { id: string }) => m.id === one.id)).toBe(false);
		expect(forB.find((m: { id: string }) => m.id === two.id)).toMatchObject({
			deleted: true,
			text: null
		});
		const forA = (await (await call('GET', `/dm/${id}`, { cookie: a.cookie })).data()).messages;
		expect(forA.some((m: { id: string }) => m.id === one.id)).toBe(true);
		const row = await env.DB.prepare('SELECT body_enc FROM dm_messages WHERE id = ?')
			.bind(two.id)
			.first<{ body_enc: string | null }>();
		expect(row!.body_enc).toBeNull();
	});

	it('read receipts show only when both people have them on', async () => {
		await send(a, id, 'read this');
		await call('POST', `/dm/${id}/read`, { cookie: b.cookie, body: {} });
		const view = await (await call('GET', `/dm/${id}`, { cookie: a.cookie })).data();
		expect(view.conversation.theirReadSeq).toBe(view.conversation.lastSeq);
		await call('PUT', '/dm/settings', { cookie: b.cookie, body: { readReceipts: false } });
		const off = await (await call('GET', `/dm/${id}`, { cookie: a.cookie })).data();
		expect(off.conversation.theirReadSeq).toBeNull();
		await call('PUT', '/dm/settings', { cookie: b.cookie, body: { readReceipts: true } });
	});

	it('unread count in the nav badge, cleared on read', async () => {
		await send(a, id, 'ping');
		expect((await (await call('GET', '/dm/unread', { cookie: b.cookie })).data()).chats).toBe(1);
		await call('POST', `/dm/${id}/read`, { cookie: b.cookie, body: {} });
		expect((await (await call('GET', '/dm/unread', { cookie: b.cookie })).data()).chats).toBe(0);
	});

	it('swear masking follows the receiver’s setting', async () => {
		const m = await (await send(b, id, 'that is shit')).data();
		const forA = (await (await call('GET', `/dm/${id}`, { cookie: a.cookie })).data()).messages;
		expect(forA.find((x: { id: string }) => x.id === m.id).text).not.toContain('shit');
		await send(a, id, 'what the shit');
		const forB = (await (await call('GET', `/dm/${id}`, { cookie: b.cookie })).data()).messages;
		expect(forB.at(-1).text).toBe('what the shit');
	});

	it('photos stay off while uploads are off', async () => {
		const res = await send(a, id, '', { image: { sha: 'x', alt: 'a cat' } });
		expect((await res.data()).error.code).toBe('dm_photos_off');
	});

	it('only members can read a conversation or get a socket ticket', async () => {
		const stranger = await member();
		expect((await call('GET', `/dm/${id}`, { cookie: stranger.cookie })).status).toBe(404);
		expect((await call('POST', `/dm/${id}/socket`, { cookie: stranger.cookie })).status).toBe(404);
		const ok = await (await call('POST', `/dm/${id}/socket`, { cookie: a.cookie })).data();
		expect(ok.socket.url).toBe(`ws://localhost:8790/socket/${id}`);
	});

	it('block stops all contact both ways and closes the sockets', async () => {
		const x = await member();
		const y = await member();
		const { id: c } = await (await start(x, y)).data();
		await call('POST', `/dm/${c}/accept`, { cookie: y.cookie });
		kicked.length = 0;
		await call('POST', `/block/${x.id}`, { cookie: y.cookie });
		await settle(env);
		expect(kicked).toContain(c);
		expect((await send(x, c, 'hello?')).status).toBe(403);
		expect((await send(y, c, 'hello?')).status).toBe(403);
		expect((await start(x, y)).status).toBe(403);
		expect(
			(await (await call('GET', `/dm/${c}`, { cookie: x.cookie })).data()).conversation.blocked
		).toBe(true);
	});
});

describe('teen rules', () => {
	it('adults and teens can’t message each other without a Trusted colleague', async () => {
		const adult = await member();
		const teen = await member({ ageBand: '14-17' });
		const a = await start(adult, teen);
		expect(a.status).toBe(403);
		expect((await a.data()).error.code).toBe('dm_teen_rules');
		expect((await start(teen, adult)).status).toBe(403);
	});

	it('teens can message other teens only if they follow each other', async () => {
		const t1 = await member({ ageBand: '14-17' });
		const t2 = await member({ ageBand: '14-17' });
		await follow(t1, t2);
		expect((await start(t1, t2)).status).toBe(403);
		await follow(t2, t1);
		const res = await start(t1, t2, 'hey');
		expect(res.status).toBe(201);
		const { id } = await res.data();
		await call('POST', `/dm/${id}/accept`, { cookie: t2.cookie });
		const view = await (await call('GET', `/dm/${id}`, { cookie: t2.cookie })).data();
		expect(view.messages[0]).toMatchObject({ kind: 'system', text: TEEN_SAFETY_NOTICE });
		expect(view.conversation.allows).toMatchObject({ photos: false, links: false });
		const link = await send(t2, id, 'see https://example.com');
		expect((await link.data()).error.code).toBe('dm_links_off');
	});

	it('flags grooming-type messages to the queue as high priority, with context', async () => {
		expect(groomingSignals('add me on snapchat')).toEqual(['other_app']);
		expect(groomingSignals('send me a pic')).toEqual(['photos']);
		expect(groomingSignals("don't tell your parents, it's our secret")).toEqual(['secrecy']);
		expect(groomingSignals('where do you live? we can meet up')).toEqual(['meeting']);
		expect(groomingSignals("I'll send you money on upi")).toEqual(['gifts_money']);
		expect(groomingSignals('how is your build going?')).toEqual([]);
		const t1 = await member({ ageBand: '14-17' });
		const t2 = await member({ ageBand: '14-17' });
		await follow(t1, t2);
		await follow(t2, t1);
		const { id } = await (await start(t1, t2, 'hey')).data();
		await call('POST', `/dm/${id}/accept`, { cookie: t2.cookie });
		await send(t1, id, 'cool robot');
		await send(t1, id, 'add me on snapchat, keep it secret');
		await settle(env);
		const report = await env.DB.prepare(
			'SELECT id, reporter_id, reason, priority, note FROM reports WHERE target = ?'
		)
			.bind(`dm:${id}`)
			.first<{
				id: string;
				reporter_id: string | null;
				reason: string;
				priority: number;
				note: string;
			}>();
		expect(report).toMatchObject({ reporter_id: null, reason: 'grooming', priority: 1 });
		expect(report!.note).toContain('other_app');
		expect(
			await count(env, 'dm_report_evidence', 'report_id = ? AND reported = 0', report!.id)
		).toBeGreaterThan(0);
	});
});

describe('Trusted colleague', () => {
	it('only a teen can create an invite; it is single-use', async () => {
		const adult = await member();
		expect((await call('POST', '/trusted/invites', { cookie: adult.cookie })).status).toBe(403);
		const t1 = await member({ ageBand: '14-17' });
		const t2 = await member({ ageBand: '14-17' });
		const { url } = await (await call('POST', '/trusted/invites', { cookie: t1.cookie })).data();
		const token = url.split('/trusted/')[1];
		expect(
			(await call('POST', '/trusted/accept', { cookie: t1.cookie, body: { token } })).status
		).toBe(400);
		const ok = await call('POST', '/trusted/accept', { cookie: t2.cookie, body: { token } });
		expect((await ok.data()).status).toBe('active');
		expect(
			(await call('POST', '/trusted/accept', { cookie: adult.cookie, body: { token } })).status
		).toBe(409);
		// Teen ↔ teen: chat right away, no request, no follow needed.
		const chat = await (await start(t2, t1, 'hi trusted')).data();
		expect(chat.state).toBe('active');
		const view = await (await call('GET', `/dm/${chat.id}`, { cookie: t1.cookie })).data();
		expect(view.conversation.trusted).toBe(true);
	});

	it('invites expire after 24 hours', async () => {
		const t = await member({ ageBand: '14-17' });
		const { url } = await (await call('POST', '/trusted/invites', { cookie: t.cookie })).data();
		await env.DB.prepare('UPDATE trusted_invites SET expires_at = ? WHERE teen_id = ?')
			.bind(Date.now() - 1, t.id)
			.run();
		const res = await call('POST', '/trusted/accept', {
			cookie: (await member()).cookie,
			body: { token: url.split('/trusted/')[1] }
		});
		expect(res.status).toBe(410);
	});

	it('teen ↔ adult waits for the parent; the parent sees names only and can remove', async () => {
		const teen = await member({ ageBand: '14-17' });
		const adult = await member();
		await parentFor(teen);
		const { url } = await (await call('POST', '/trusted/invites', { cookie: teen.cookie })).data();
		const res = await call('POST', '/trusted/accept', {
			cookie: adult.cookie,
			body: { token: url.split('/trusted/')[1] }
		});
		expect((await res.data()).status).toBe('pending_parent');
		// No messages before the parent approves.
		expect((await start(adult, teen)).status).toBe(403);
		const mail = await lastEmail();
		expect(mail!.template).toBe('trusted_colleague_request');
		const parentToken = /\/trusted\/parent\/([A-Za-z0-9_-]+)/.exec(mail!.body)![1]!;
		expect(
			(
				await call('POST', `/trusted/parent/${parentToken}/decision`, {
					body: { decision: 'approve' }
				})
			).status
		).toBe(400);
		expect(
			(
				await call('POST', `/trusted/parent/${parentToken}/decision`, {
					body: { decision: 'approve', guardian: true }
				})
			).status
		).toBe(200);
		expect(await count(env, 'consents', "user_id = ? AND type = 'trusted_parent'", teen.id)).toBe(
			1
		);

		const chat = await (await start(adult, teen, 'Happy to review your robot')).data();
		expect(chat.state).toBe('active');
		const view = await (await call('GET', `/dm/${chat.id}`, { cookie: teen.cookie })).data();
		expect(view.conversation).toMatchObject({
			teen: 'mixed',
			trusted: true,
			allows: { photos: false, links: true, linkPreviewOnly: true }
		});

		const { parentPage } = await import('#lib/server/dm/trusted.ts');
		const { Db } = await import('#lib/server/db.ts');
		const page = await parentPage(env, new Db(env.DB), parentToken);
		expect(page.state).toBe('open');
		if (page.state !== 'open') return;
		expect(page.colleagues).toHaveLength(1);
		expect(JSON.stringify(page)).not.toContain('robot');
		kicked.length = 0;
		await call('POST', `/trusted/parent/${parentToken}/remove`, {
			body: { id: page.colleagues[0]!.id }
		});
		expect(kicked).toContain(chat.id);
		expect((await send(adult, chat.id, 'hello?')).status).toBe(403);
	});

	it('the teen removes one silently, and no more than 10 at once', async () => {
		const teen = await member({ ageBand: '14-17' });
		const friend = await member({ ageBand: '14-17' });
		const { url } = await (await call('POST', '/trusted/invites', { cookie: teen.cookie })).data();
		await call('POST', '/trusted/accept', {
			cookie: friend.cookie,
			body: { token: url.split('/trusted/')[1] }
		});
		const before = await count(env, 'notifications', 'user_id = ?', friend.id);
		const list = await (await call('GET', '/trusted', { cookie: teen.cookie })).data();
		expect(
			(await call('DELETE', `/trusted/${list.items[0].id}`, { cookie: friend.cookie })).status
		).toBe(404);
		expect(
			(await call('DELETE', `/trusted/${list.items[0].id}`, { cookie: teen.cookie })).status
		).toBe(200);
		expect(await count(env, 'notifications', 'user_id = ?', friend.id)).toBe(before);

		for (let i = 0; i < 10; i++)
			await env.DB.prepare(
				"INSERT INTO trusted_colleagues (id, teen_id, other_id, status, created_at) VALUES (?, ?, ?, 'active', ?)"
			)
				.bind(ulid(), teen.id, (await createUser(env)).id, Date.now())
				.run();
		expect((await call('POST', '/trusted/invites', { cookie: teen.cookie })).status).toBe(409);
	});
});

describe('reports and moderator access', () => {
	it('a report keeps the reported messages and context; teens’ reports are high priority', async () => {
		const t1 = await member({ ageBand: '14-17' });
		const t2 = await member({ ageBand: '14-17' });
		await follow(t1, t2);
		await follow(t2, t1);
		const { id } = await (await start(t1, t2, 'hey')).data();
		await call('POST', `/dm/${id}/accept`, { cookie: t2.cookie });
		for (const text of ['one', 'two', 'three']) await send(t1, id, text);
		const bad = await (await send(t1, id, 'you are stupid')).data();
		const res = await call('POST', `/dm/${id}/report`, {
			cookie: t2.cookie,
			body: { reason: 'harassment', messageIds: [bad.id] }
		});
		expect(res.status).toBe(201);
		const report = await env.DB.prepare(
			'SELECT id, priority FROM reports WHERE target = ? AND reporter_id = ?'
		)
			.bind(`dm:${id}`, t2.id)
			.first<{ id: string; priority: number }>();
		expect(report!.priority).toBe(1);
		expect(
			await count(env, 'dm_report_evidence', 'report_id = ? AND reported = 1', report!.id)
		).toBe(1);
		expect(
			await count(env, 'dm_report_evidence', 'report_id = ? AND reported = 0', report!.id)
		).toBeGreaterThanOrEqual(4);
		// The copy survives the sender deleting the message.
		await call('DELETE', `/dm/messages/${bad.id}?scope=all`, { cookie: t1.cookie });

		const admin = await createUser(env, { role: 'admin' });
		const item = await (
			await call('GET', `/admin/triage/item?key=${encodeURIComponent(`dm:${id}`)}`, {
				cookie: admin.cookie
			})
		).data();
		expect(item.kind).toBe('dm');
		expect(JSON.stringify(item)).not.toContain('stupid');
		const before = await count(
			env,
			'moderation_actions',
			"target = ? AND action = 'dm_access'",
			`dm:${id}`
		);
		const opened = await (
			await call('POST', `/admin/dm/${id}/evidence`, { cookie: admin.cookie })
		).data();
		expect(
			opened.messages.some(
				(m: { text: string; reported: boolean }) => m.text === 'you are stupid' && m.reported
			)
		).toBe(true);
		const log = await env.DB.prepare(
			"SELECT reason FROM moderation_actions WHERE target = ? AND action = 'dm_access' ORDER BY created_at DESC"
		)
			.bind(`dm:${id}`)
			.first<{ reason: string }>();
		expect(
			await count(env, 'moderation_actions', "target = ? AND action = 'dm_access'", `dm:${id}`)
		).toBe(before + 1);
		expect(log!.reason).not.toContain('stupid');
	});

	it('moderators can’t open a conversation that has no report', async () => {
		const a = await member();
		const b = await member();
		const { id } = await (await start(a, b)).data();
		const admin = await createUser(env, { role: 'admin' });
		expect((await call('POST', `/admin/dm/${id}/evidence`, { cookie: admin.cookie })).status).toBe(
			404
		);
		expect(
			(
				await call('GET', `/admin/triage/item?key=${encodeURIComponent(`dm:${id}`)}`, {
					cookie: admin.cookie
				})
			).status
		).toBe(404);
	});
});

describe('retention', () => {
	it('deletes messages 30 days after both people delete them', async () => {
		const { pruneDms } = await import('#lib/server/dm/retention.ts');
		const a = await member();
		const b = await member();
		const { id } = await (await start(a, b, 'keep me for now')).data();
		await call('POST', `/dm/${id}/accept`, { cookie: b.cookie });
		await send(b, id, 'reply');
		await call('POST', `/dm/${id}/clear`, { cookie: a.cookie });
		await pruneDms(env, Date.now() + 31 * 86_400_000);
		expect(await count(env, 'dm_messages', 'conversation_id = ?', id)).toBe(2);
		await call('POST', `/dm/${id}/clear`, { cookie: b.cookie });
		await pruneDms(env, Date.now() + 10 * 86_400_000);
		expect(await count(env, 'dm_messages', 'conversation_id = ?', id)).toBe(2);
		await pruneDms(env, Date.now() + 31 * 86_400_000);
		expect(await count(env, 'dm_messages', 'conversation_id = ?', id)).toBe(0);
	});
});
