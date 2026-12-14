// Notifications API (build-spec › API › Notifications): the bell, notification settings,
// Web Push subscriptions, Telegram and Discord connections.
import { Hono } from 'hono';
import { prefsPatchStatement } from '../prefs.ts';
import type { ApiEnv } from './app.ts';
import { jsonBody } from './app.ts';
import { ApiError, errors } from '../errors.ts';
import type { SessionUser, UserPrefs } from '../auth/session.ts';
import { decodeCursor, encodeCursor } from '../content/feed.ts';
import {
	CHANNELS,
	EVENTS,
	NOTIFICATION_TABS,
	SETTINGS_EVENTS,
	channelEnabled,
	type Channel,
	type NotificationTab
} from '../notify/events.ts';
import { describeNotification } from '../notify/describe.ts';
import { DEFAULT_QUIET } from '../notify/deliver.ts';
import { pushEndpointAllowed, sendPush, vapidPublicKeyOrNull } from '../notify/webpush.ts';
import {
	DISCORD_WEBHOOK,
	registerTelegramWebhook,
	sendDiscord,
	sendTelegram
} from '../notify/chat.ts';
import { b64url, keyedHash, randomToken, timingSafeEqual } from '../keys.ts';
import { encrypt } from '../crypto.ts';
import { consentStatement } from '../consent.ts';
import { ulid } from '../../shared/ulid.ts';
import { deviceLabel } from '../http.ts';

const PAGE = 25;
const LINK_CODE_TTL_MS = 30 * 60_000;
const MAX_DEVICES = 10;

function member(me: SessionUser | null): SessionUser {
	if (!me) throw errors.unauthorized();
	if (me.status === 'banned' || me.status === 'deleting') throw errors.forbidden();
	return me;
}

const typesForTab = (tab: NotificationTab) =>
	tab === 'all'
		? null
		: Object.entries(EVENTS)
				.filter(([, e]) => e.tab === tab)
				.map(([t]) => t);

export function notificationRoutes() {
	const r = new Hono<ApiEnv>();

	r.get('/notifications', async (c) => {
		const me = member(c.get('me'));
		const tabQ = c.req.query('tab') ?? 'all';
		const tab = (NOTIFICATION_TABS as readonly string[]).includes(tabQ)
			? (tabQ as NotificationTab)
			: 'all';
		const limit = Math.min(Math.max(Number(c.req.query('limit') ?? PAGE) || PAGE, 1), PAGE);
		const cursor = decodeCursor(c.req.query('cursor') ?? null);
		const types = typesForTab(tab);
		const params: unknown[] = [me.id, Date.now() - 30 * 86_400_000];
		let where = 'n.user_id = ? AND n.created_at > ?';
		if (cursor) {
			where += ' AND (n.created_at < ? OR (n.created_at = ? AND n.id < ?))';
			params.push(cursor.k, cursor.k, cursor.id);
		}
		if (types) {
			where += ` AND n.type IN (${types.map(() => '?').join(',')})`;
			params.push(...types);
		}
		const rows = await c.get('db').all<{
			id: string;
			type: string;
			target: string;
			url: string;
			grouped_count: number;
			read_at: number | null;
			created_at: number;
			actor_handle: string | null;
			actor_name: string | null;
			actor_avatar: string | null;
		}>(
			`SELECT n.id, n.type, n.target, n.url, n.grouped_count, n.read_at, n.created_at,
			        u.handle AS actor_handle, u.display_name AS actor_name, u.avatar_key AS actor_avatar
			   FROM notifications n INDEXED BY notifications_user_created
			   LEFT JOIN users u ON u.id = n.actor_id
			  WHERE ${where}
			  ORDER BY n.created_at DESC, n.id DESC LIMIT ?`,
			...params,
			limit + 1
		);
		const more = rows.length > limit;
		const page = rows.slice(0, limit);
		const unread = await c
			.get('db')
			.first<{ n: number }>(
				'SELECT COUNT(*) AS n FROM (SELECT 1 FROM notifications WHERE user_id = ? AND read_at IS NULL LIMIT 100)',
				me.id
			);
		return c.json({
			items: page.map((n) => ({
				id: n.id,
				type: n.type,
				text: describeNotification(n.type, n.actor_name, n.grouped_count),
				url: n.url,
				count: n.grouped_count,
				read: n.read_at !== null,
				createdAt: n.created_at,
				actor: n.actor_handle
					? { handle: n.actor_handle, displayName: n.actor_name, avatarKey: n.actor_avatar }
					: null
			})),
			unread: unread?.n ?? 0,
			nextCursor: more
				? encodeCursor({ k: page[page.length - 1]!.created_at, id: page[page.length - 1]!.id })
				: null
		});
	});

	r.post('/notifications/read', async (c) => {
		const me = member(c.get('me'));
		const body = await jsonBody<{ ids?: unknown; all?: unknown }>(c.req.raw);
		const now = Date.now();
		if (body.all === true) {
			await c
				.get('db')
				.run(
					'UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL',
					now,
					me.id
				);
		} else {
			const ids = Array.isArray(body.ids)
				? body.ids.filter((x): x is string => typeof x === 'string' && /^[0-9A-Z]{26}$/.test(x))
				: [];
			if (!ids.length || ids.length > 50) throw errors.badRequest();
			await c
				.get('db')
				.run(
					`UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL AND id IN (${ids.map(() => '?').join(',')})`,
					now,
					me.id,
					...ids
				);
		}
		return c.json({ ok: true });
	});

	r.get('/me/notify-settings', async (c) => {
		const me = member(c.get('me'));
		const db = c.get('db');
		const [devices, connections] = await Promise.all([
			db.all<{ id: string; ua: string | null; created_at: number; last_ok: number | null }>(
				'SELECT id, ua, created_at, last_ok FROM push_subscriptions WHERE user_id = ? ORDER BY created_at DESC LIMIT 20',
				me.id
			),
			db.all<{ kind: string; active: number; target_enc: string | null }>(
				'SELECT kind, active, target_enc FROM connections WHERE user_id = ?',
				me.id
			)
		]);
		const moderator =
			me.role === 'admin' ||
			!!(await db.first('SELECT 1 FROM community_mods WHERE user_id = ? LIMIT 1', me.id));
		const connected = (k: string) =>
			connections.some((x) => x.kind === k && x.active === 1 && x.target_enc);
		return c.json({
			events: SETTINGS_EVENTS.filter((e) => moderator || !e.moderatorsOnly).map((e) => ({
				type: e.type,
				label: e.label,
				channels: Object.fromEntries(
					e.channels.map((ch) => [ch, channelEnabled(me.prefs, e.type, ch)])
				)
			})),
			quietHours: me.prefs.quietHours ?? DEFAULT_QUIET,
			bundlePush: me.prefs.bundlePush !== false,
			devices: devices.map((d) => ({
				id: d.id,
				label: d.ua ?? 'Browser',
				createdAt: d.created_at,
				lastOk: d.last_ok
			})),
			telegram: connected('telegram'),
			discord: connected('discord'),
			// null when push isn't set up on the server; the browser then shows code PUSH-CONFIG.
			vapidPublicKey: vapidPublicKeyOrNull(c.env.VAPID_PRIVATE_KEY)
		});
	});

	r.put('/me/notify-settings', async (c) => {
		const me = member(c.get('me'));
		const body = await jsonBody<{ notify?: unknown; quietHours?: unknown; bundlePush?: unknown }>(
			c.req.raw
		);
		// A merge patch of only what was sent, applied in SQL (see prefs.ts).
		const prefs: Partial<UserPrefs> & { notify: Record<string, Record<string, boolean>> } = {
			notify: {}
		};
		if (body.notify !== undefined) {
			if (!body.notify || typeof body.notify !== 'object') throw errors.badRequest();
			for (const [type, chans] of Object.entries(body.notify as Record<string, unknown>)) {
				const ev = SETTINGS_EVENTS.find((e) => e.type === type);
				if (!ev || !chans || typeof chans !== 'object')
					throw errors.badRequest('Unknown notification type.', 'notify');
				const next: Record<string, boolean> = {};
				for (const [ch, on] of Object.entries(chans as Record<string, unknown>)) {
					if (
						!(CHANNELS as readonly string[]).includes(ch) ||
						!ev.channels.includes(ch as Channel) ||
						typeof on !== 'boolean'
					) {
						throw errors.badRequest('Unknown channel.', 'notify');
					}
					next[ch] = on;
				}
				prefs.notify[type] = next;
			}
		}
		if (body.quietHours !== undefined) {
			const q = body.quietHours as Record<string, unknown>;
			const hhmm = (v: unknown) => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
			if (!q || typeof q.enabled !== 'boolean' || !hhmm(q.start) || !hhmm(q.end))
				throw errors.badRequest('Use HH:MM times.', 'quiet_hours');
			prefs.quietHours = { enabled: q.enabled, start: q.start as string, end: q.end as string };
		}
		if (body.bundlePush !== undefined) {
			if (typeof body.bundlePush !== 'boolean') throw errors.badRequest();
			prefs.bundlePush = body.bundlePush;
		}
		await prefsPatchStatement(c.env.DB, me.id, prefs).run();
		return c.json({ ok: true });
	});

	r.post('/push/subscribe', async (c) => {
		const me = member(c.get('me'));
		const body = await jsonBody<{
			endpoint?: unknown;
			keys?: { p256dh?: unknown; auth?: unknown };
		}>(c.req.raw);
		const endpoint = typeof body.endpoint === 'string' ? body.endpoint : '';
		const p256dh = typeof body.keys?.p256dh === 'string' ? body.keys.p256dh : '';
		const auth = typeof body.keys?.auth === 'string' ? body.keys.auth : '';
		if (!vapidPublicKeyOrNull(c.env.VAPID_PRIVATE_KEY))
			throw new ApiError(
				503,
				'push_not_configured',
				'Push notifications aren’t set up on Cleed yet.'
			);
		if (!pushEndpointAllowed(endpoint, c.env.APP_ENV === 'development'))
			throw errors.badRequest('That push service is not supported.', 'push_endpoint');
		try {
			const pk = b64url.decode(p256dh);
			if (pk.length !== 65 || pk[0] !== 4 || b64url.decode(auth).length !== 16)
				throw new Error('keys');
		} catch {
			throw errors.badRequest('That subscription is not valid.', 'push_keys');
		}
		const db = c.get('db');
		const count = await db.first<{ n: number }>(
			'SELECT COUNT(*) AS n FROM push_subscriptions WHERE user_id = ? AND endpoint <> ?',
			me.id,
			endpoint
		);
		if ((count?.n ?? 0) >= MAX_DEVICES)
			throw new ApiError(
				409,
				'push_devices_max',
				`Up to ${MAX_DEVICES} devices. Remove one in Settings first.`
			);
		const now = Date.now();
		await c.env.DB.batch([
			c.env.DB.prepare(
				`INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth, ua, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)
				 ON CONFLICT (endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, ua = excluded.ua`
			).bind(
				ulid(now),
				me.id,
				endpoint,
				p256dh,
				auth,
				deviceLabel(c.req.header('user-agent') ?? null),
				now
			),
			await consentStatement(c.env, c.req.raw, me.id, 'push', 'given', 'browser_prompt', now),
			c.env.DB.prepare(
				`UPDATE users SET prefs = json_set(prefs, '$.pushPrompted', json('true')) WHERE id = ?`
			).bind(me.id)
		]);
		return c.json({ ok: true }, 201);
	});

	r.delete('/push/subscribe', async (c) => {
		const me = member(c.get('me'));
		const body = await jsonBody<{ endpoint?: unknown; id?: unknown }>(c.req.raw);
		const db = c.get('db');
		const res =
			typeof body.id === 'string'
				? await db.run(
						'DELETE FROM push_subscriptions WHERE id = ? AND user_id = ?',
						body.id,
						me.id
					)
				: typeof body.endpoint === 'string'
					? await db.run(
							'DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?',
							body.endpoint,
							me.id
						)
					: null;
		if (!res) throw errors.badRequest();
		if (res.meta.changes)
			await (
				await consentStatement(c.env, c.req.raw, me.id, 'push', 'withdrawn', 'settings')
			).run();
		return c.json({ ok: true });
	});

	r.post('/push/test', async (c) => {
		const me = member(c.get('me'));
		const subs = await c
			.get('db')
			.all<{ id: string; endpoint: string; p256dh: string; auth: string }>(
				'SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ? LIMIT 10',
				me.id
			);
		if (!subs.length) throw new ApiError(409, 'no_devices', 'Turn on push on this device first.');
		const body = await jsonBody<{ endpoint?: unknown }>(c.req.raw).catch(
			() => ({}) as { endpoint?: unknown }
		);
		// With an endpoint, only this device is tested (the explainer sheet); otherwise every device.
		const only = typeof body.endpoint === 'string' ? body.endpoint : null;
		const targets = only ? subs.filter((s) => s.endpoint === only) : subs;
		if (!targets.length)
			throw new ApiError(409, 'push_resubscribe', 'This device needs to turn on push again.');
		let sent = 0;
		const failures: { status: number; reason: string }[] = [];
		for (const s of targets) {
			const res = await sendPush(c.env, s, {
				title: 'Cleed',
				body: "Test notification. You're all set.",
				url: '/settings/notifications',
				tag: 'test'
			});
			if (res.ok) {
				sent++;
				await c
					.get('db')
					.run('UPDATE push_subscriptions SET last_ok = ? WHERE id = ?', Date.now(), s.id);
				continue;
			}
			failures.push({ status: res.status, reason: res.reason ?? 'rejected' });
			// Gone, or made with an older VAPID key: drop it so the browser subscribes again.
			if (res.gone || res.reason === 'credentials')
				await c.get('db').run('DELETE FROM push_subscriptions WHERE id = ?', s.id);
		}
		if (!sent && failures.length) {
			const f = failures[0]!;
			if (f.reason === 'not_configured')
				throw new ApiError(
					503,
					'push_not_configured',
					'Push notifications aren’t set up on Cleed yet.'
				);
			if (only && (f.reason === 'credentials' || f.status === 404 || f.status === 410))
				throw new ApiError(409, 'push_resubscribe', 'This device needs to turn on push again.');
			throw new ApiError(
				502,
				'push_send_failed',
				`The push service refused the test (${f.status || f.reason}). Try again in a minute.`
			);
		}
		return c.json({ sent, devices: targets.length });
	});

	// Settings › Connections › Telegram: Connect returns a one-time t.me link; Disconnect removes it.
	r.post('/me/connections/telegram', async (c) => {
		const me = member(c.get('me'));
		const body = await jsonBody<{ action?: unknown; consent?: unknown }>(c.req.raw);
		const now = Date.now();
		if (body.action === 'disconnect') {
			const res = await c
				.get('db')
				.run("DELETE FROM connections WHERE user_id = ? AND kind = 'telegram'", me.id);
			if (res.meta.changes)
				await (
					await consentStatement(
						c.env,
						c.req.raw,
						me.id,
						'connection_telegram',
						'withdrawn',
						'settings',
						now
					)
				).run();
			return c.json({ connected: false });
		}
		if (body.action !== 'connect') throw errors.badRequest();
		if (body.consent !== true)
			throw errors.badRequest('Confirm the Telegram notice to connect.', 'consent_required');
		const code = randomToken(18);
		const codeHash = await keyedHash(c.env.DATA_KEY, 'code', code);
		await c.env.DB.batch([
			c.env.DB.prepare(
				"DELETE FROM connections WHERE user_id = ? AND kind = 'telegram' AND target_enc IS NULL"
			).bind(me.id),
			c.env.DB.prepare(
				"INSERT INTO connections (id, user_id, kind, link_code_hash, active, created_at) VALUES (?, ?, 'telegram', ?, 0, ?)"
			).bind(ulid(now), me.id, codeHash, now),
			await consentStatement(c.env, c.req.raw, me.id, 'connection_telegram', 'given', 'button', now)
		]);
		// The bot's webhook is registered once, the first time anyone connects.
		const marker = await c
			.get('db')
			.first('SELECT 1 FROM counters WHERE key = ?', 'telegram_webhook_v1');
		if (!marker) {
			c.executionCtx.waitUntil(
				registerTelegramWebhook(c.env).then((ok) =>
					ok
						? c.env.DB.prepare('INSERT OR IGNORE INTO counters (key, value) VALUES (?, 1)')
								.bind('telegram_webhook_v1')
								.run()
						: null
				)
			);
		}
		return c.json({
			url: `https://t.me/${c.env.TELEGRAM_BOT_USERNAME}?start=${code}`,
			expiresAt: now + LINK_CODE_TTL_MS
		});
	});

	r.post('/telegram/webhook', async (c) => {
		const secret = c.req.header('x-telegram-bot-api-secret-token') ?? '';
		if (!c.env.TELEGRAM_WEBHOOK_SECRET || !timingSafeEqual(secret, c.env.TELEGRAM_WEBHOOK_SECRET))
			throw errors.forbidden();
		let update: { message?: { text?: string; chat?: { id?: number | string; type?: string } } };
		try {
			update = JSON.parse(await c.req.text());
		} catch {
			return c.json({ ok: true });
		}
		const text = update.message?.text ?? '';
		const chatId = update.message?.chat?.id;
		const m = /^\/start\s+([A-Za-z0-9_-]{16,40})$/.exec(text.trim());
		if (!m || chatId === undefined || update.message?.chat?.type !== 'private')
			return c.json({ ok: true });
		const codeHash = await keyedHash(c.env.DATA_KEY, 'code', m[1]!);
		const now = Date.now();
		const conn = await c
			.get('db')
			.first<{ id: string; user_id: string; created_at: number }>(
				"SELECT id, user_id, created_at FROM connections WHERE link_code_hash = ? AND kind = 'telegram'",
				codeHash
			);
		if (!conn || now - conn.created_at > LINK_CODE_TTL_MS) {
			c.executionCtx.waitUntil(
				sendTelegram(
					c.env,
					String(chatId),
					'That link has expired. Open Settings › Connections on Cleed and try again.'
				)
			);
			return c.json({ ok: true });
		}
		await c.env.DB.batch([
			c.env.DB.prepare(
				"DELETE FROM connections WHERE user_id = ? AND kind = 'telegram' AND id <> ?"
			).bind(conn.user_id, conn.id),
			c.env.DB.prepare(
				'UPDATE connections SET target_enc = ?, link_code_hash = NULL, active = 1, failures = 0 WHERE id = ?'
			).bind(await encrypt(String(chatId), c.env.DATA_KEY), conn.id)
		]);
		c.executionCtx.waitUntil(
			sendTelegram(c.env, String(chatId), 'Connected. Cleed notifications will arrive here.')
		);
		return c.json({ ok: true });
	});

	r.put('/me/connections/discord', async (c) => {
		const me = member(c.get('me'));
		const body = await jsonBody<{ url?: unknown; consent?: unknown }>(c.req.raw);
		const now = Date.now();
		if (body.url === null || body.url === '') {
			const res = await c
				.get('db')
				.run("DELETE FROM connections WHERE user_id = ? AND kind = 'discord'", me.id);
			if (res.meta.changes)
				await (
					await consentStatement(
						c.env,
						c.req.raw,
						me.id,
						'connection_discord',
						'withdrawn',
						'settings',
						now
					)
				).run();
			return c.json({ connected: false });
		}
		const url = typeof body.url === 'string' ? body.url.trim() : '';
		if (!DISCORD_WEBHOOK.test(url))
			throw errors.badRequest(
				'Paste a webhook URL that starts with https://discord.com/api/webhooks/',
				'discord_url'
			);
		if (body.consent !== true)
			throw errors.badRequest('Confirm the Discord notice to connect.', 'consent_required');
		const test = await sendDiscord(
			c.env,
			url,
			'Connected. Cleed notifications will arrive in this channel.'
		);
		if (!test.ok)
			throw errors.badRequest(
				"Discord didn't accept a test message. Check the webhook URL.",
				'discord_test_failed'
			);
		await c.env.DB.batch([
			c.env.DB.prepare("DELETE FROM connections WHERE user_id = ? AND kind = 'discord'").bind(
				me.id
			),
			c.env.DB.prepare(
				"INSERT INTO connections (id, user_id, kind, target_enc, active, created_at) VALUES (?, ?, 'discord', ?, 1, ?)"
			).bind(ulid(now), me.id, await encrypt(url, c.env.DATA_KEY), now),
			await consentStatement(c.env, c.req.raw, me.id, 'connection_discord', 'given', 'button', now)
		]);
		return c.json({ connected: true });
	});

	return r;
}
