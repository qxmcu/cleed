// /api/dm/*: direct messages and Trusted colleagues. /api/trusted/parent/*: the parent's page
// (no sign-in; the emailed token is the key).
import { Hono } from 'hono';
import type { ApiEnv } from './app.ts';
import { jsonBody } from './app.ts';
import { errors } from '../errors.ts';
import { requireWriter } from '../permissions.ts';
import { enforceWriteLimit } from '../ratelimit.ts';
import { recordConsent } from '../consent.ts';
import * as dm from '../dm/service.ts';
import * as trusted from '../dm/trusted.ts';
import { socketTicket } from '../dm/relay.ts';

const ID = /^[0-9A-HJKMNP-TV-Z]{26}$/;
const id = (raw: string) => {
	if (!ID.test(raw)) throw errors.notFound();
	return raw;
};

export function dmRoutes() {
	const r = new Hono<ApiEnv>();
	for (const path of ['/dm', '/dm/*', '/trusted', '/trusted/*'])
		r.use(path, async (c, next) => {
			c.header('cache-control', 'private, no-store');
			await next();
		});
	const wait =
		(c: { executionCtx: { waitUntil(p: Promise<unknown>): void } }) => (p: Promise<unknown>) =>
			c.executionCtx.waitUntil(p);
	const me = (c: { get(k: 'me'): ApiEnv['Variables']['me'] }) => {
		const m = c.get('me');
		if (!m) throw errors.unauthorized();
		return m;
	};

	// The DM checkpoint: "How messages work", ticked before the first message.
	r.post('/dm/terms', async (c) => {
		const m = requireWriter(c.get('me'));
		const body = await jsonBody<{ agree?: unknown }>(c.req.raw);
		if (body.agree !== true) throw errors.badRequest('Tick the box to continue.', 'agree_required');
		await recordConsent(c.env, c.req.raw, m.id, 'dm_terms', 'given');
		return c.json({ ok: true }, 201);
	});

	r.get('/dm', async (c) => {
		const folder = c.req.query('folder') === 'requests' ? 'requests' : 'inbox';
		return c.json(await dm.inbox(c.env, c.get('db'), me(c), folder, c.req.query('cursor') ?? null));
	});
	r.get('/dm/unread', async (c) => c.json(await dm.unreadCounts(c.get('db'), me(c))));
	r.post('/dm', async (c) => {
		const m = requireWriter(c.get('me'));
		await enforceWriteLimit(c.env, m);
		return c.json(
			await dm.startConversation(c.env, c.get('db'), m, await jsonBody(c.req.raw), wait(c)),
			201
		);
	});
	r.get('/dm/:id', async (c) => {
		const before = Number(c.req.query('before'));
		return c.json(
			await dm.listMessages(
				c.env,
				c.get('db'),
				me(c),
				id(c.req.param('id')),
				Number.isSafeInteger(before) && before > 0 ? before : null
			)
		);
	});
	// Fresh links for chat photos whose signed links ran out (?sha=<sha>&sha=<sha>...).
	r.get('/dm/:id/media', async (c) =>
		c.json({
			urls: await dm.freshMediaLinks(
				c.env,
				c.get('db'),
				me(c),
				id(c.req.param('id')),
				c.req.queries('sha') ?? []
			)
		})
	);
	r.get('/dm/:id/changes', async (c) => {
		const v = Number(c.req.query('v'));
		if (!Number.isSafeInteger(v) || v < 0) throw errors.badRequest();
		return c.json(await dm.changes(c.env, c.get('db'), me(c), id(c.req.param('id')), v));
	});
	r.post('/dm/:id/socket', async (c) => {
		const m = me(c);
		const conversationId = id(c.req.param('id'));
		// Only members get a ticket (this throws for anyone else).
		await dm.listMessages(c.env, c.get('db'), m, conversationId, 1);
		return c.json({ socket: await socketTicket(c.env, conversationId, m.id) });
	});
	r.post('/dm/:id/messages', async (c) => {
		const m = requireWriter(c.get('me'));
		await enforceWriteLimit(c.env, m);
		return c.json(
			await dm.sendMessage(
				c.env,
				c.get('db'),
				m,
				id(c.req.param('id')),
				await jsonBody(c.req.raw),
				wait(c)
			),
			201
		);
	});
	r.post('/dm/:id/accept', async (c) =>
		c.json(
			await dm.answerRequest(
				c.env,
				c.get('db'),
				requireWriter(c.get('me')),
				id(c.req.param('id')),
				'accept',
				wait(c)
			)
		)
	);
	r.post('/dm/:id/decline', async (c) =>
		c.json(
			await dm.answerRequest(c.env, c.get('db'), me(c), id(c.req.param('id')), 'decline', wait(c))
		)
	);
	r.post('/dm/:id/read', async (c) => {
		const body = await jsonBody<{ seq?: unknown }>(c.req.raw);
		return c.json(
			await dm.markRead(c.env, c.get('db'), me(c), id(c.req.param('id')), body.seq, wait(c))
		);
	});
	r.post('/dm/:id/clear', async (c) =>
		c.json(await dm.clearConversation(c.env, c.get('db'), me(c), id(c.req.param('id'))))
	);
	r.post('/dm/:id/mute', async (c) => {
		const body = await jsonBody<{ muted?: unknown }>(c.req.raw);
		return c.json(
			await dm.setMuted(c.get('db'), me(c), id(c.req.param('id')), body.muted === true)
		);
	});
	r.post('/dm/:id/report', async (c) => {
		const m = me(c);
		await enforceWriteLimit(c.env, m);
		return c.json(
			await dm.reportConversation(
				c.env,
				c.get('db'),
				m,
				id(c.req.param('id')),
				await jsonBody(c.req.raw),
				wait(c)
			),
			201
		);
	});
	r.patch('/dm/messages/:id', async (c) => {
		const m = requireWriter(c.get('me'));
		const body = await jsonBody<{ text?: unknown }>(c.req.raw);
		return c.json(
			await dm.editMessage(c.env, c.get('db'), m, id(c.req.param('id')), body.text, wait(c))
		);
	});
	r.delete('/dm/messages/:id', async (c) => {
		const scope = c.req.query('scope') === 'all' ? 'all' : 'me';
		return c.json(
			await dm.deleteMessage(c.env, c.get('db'), me(c), id(c.req.param('id')), scope, wait(c))
		);
	});
	r.put('/dm/messages/:id/reaction', async (c) => {
		const body = await jsonBody<{ emoji?: unknown }>(c.req.raw);
		return c.json(
			await dm.react(
				c.env,
				c.get('db'),
				requireWriter(c.get('me')),
				id(c.req.param('id')),
				body.emoji ?? null,
				wait(c)
			)
		);
	});

	// Settings › Messages: read receipts.
	r.put('/dm/settings', async (c) => {
		const m = me(c);
		const body = await jsonBody<{ readReceipts?: unknown }>(c.req.raw);
		if (typeof body.readReceipts !== 'boolean') throw errors.badRequest();
		await c
			.get('db')
			.run(
				"UPDATE users SET prefs = json_set(prefs, '$.dm.readReceipts', json(?)), updated_at = ? WHERE id = ?",
				body.readReceipts ? 'true' : 'false',
				Date.now(),
				m.id
			);
		return c.json({ ok: true });
	});

	// Trusted colleagues.
	r.get('/trusted', async (c) => c.json({ items: await trusted.listTrusted(c.get('db'), me(c)) }));
	r.post('/trusted/invites', async (c) => {
		const m = requireWriter(c.get('me'));
		await enforceWriteLimit(c.env, m);
		return c.json(await trusted.createInvite(c.env, c.get('db'), m), 201);
	});
	r.post('/trusted/accept', async (c) => {
		const body = await jsonBody<{ token?: unknown }>(c.req.raw);
		if (typeof body.token !== 'string') throw errors.badRequest();
		return c.json(
			await trusted.acceptInvite(c.env, c.get('db'), requireWriter(c.get('me')), body.token),
			201
		);
	});
	r.delete('/trusted/:id', async (c) =>
		c.json(await trusted.removeTrusted(c.env, c.get('db'), c.get('me'), id(c.req.param('id'))))
	);
	r.post('/trusted/email-parent', async (c) =>
		c.json(await trusted.emailParentList(c.env, c.get('db'), c.get('me')))
	);

	// The parent's page (token from the email).
	r.post('/trusted/parent/:token/decision', async (c) =>
		c.json(
			await trusted.parentDecide(
				c.env,
				c.get('db'),
				c.req.raw,
				c.req.param('token'),
				await jsonBody(c.req.raw)
			)
		)
	);
	r.post('/trusted/parent/:token/remove', async (c) => {
		const body = await jsonBody<{ id?: unknown }>(c.req.raw);
		return c.json(await trusted.parentRemove(c.env, c.get('db'), c.req.param('token'), body.id));
	});
	return r;
}
