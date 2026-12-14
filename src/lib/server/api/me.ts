// /api/me: the signed-in member's own account (build-spec › API › Me).
import { Hono } from 'hono';
import type { ApiEnv } from './app.ts';
import { jsonBody } from './app.ts';
import { errors } from '../errors.ts';
import { isProvider, PROVIDER_NAMES, type Provider } from '../auth/providers.ts';
import { canTurnOffSwearMasking } from '../permissions.ts';
import { consentStatement } from '../consent.ts';
import { sendProviderEmail } from '../security-email.ts';
import { notify } from '../notify/notify.ts';
import {
	INTEREST_GROUPS,
	INTEREST_TOPICS,
	INTERESTS_MAX,
	isInterest
} from '../../shared/interests.ts';
import { THEMES } from '../../shared/theme.ts';
import type { UserPrefs } from '../auth/session.ts';

export function meRoutes() {
	const r = new Hono<ApiEnv>();

	r.get('/me', (c) => {
		const me = c.get('me');
		if (!me) throw errors.unauthorized();
		const { sessionId: _s, sessionRenewed: _r, ...rest } = me;
		return c.json({ me: rest });
	});

	// Linking happens through OAuth; this returns where to send the browser.
	r.post('/me/identities/:provider/link', (c) => {
		const me = c.get('me');
		if (!me) throw errors.unauthorized();
		const p = c.req.param('provider');
		if (!isProvider(p)) throw errors.notFound();
		return c.json({ url: `/auth/${p}/start?link=1` });
	});

	r.delete('/me/identities/:id', async (c) => {
		const me = c.get('me');
		if (!me) throw errors.unauthorized();
		const db = c.get('db');
		const rows = await db.all<{ id: string; provider: Provider }>(
			'SELECT id, provider FROM identities WHERE user_id = ?',
			me.id
		);
		const target = rows.find((r) => r.id === c.req.param('id'));
		if (!target) throw errors.notFound();
		if (rows.length < 2) {
			throw errors.badRequest(
				'Link another sign-in method before removing this one.',
				'last_identity'
			);
		}
		// The count guard sits in the DELETE itself, so two unlinks at once can't both pass and
		// leave the account with no way to sign in.
		const removed = await c.env.DB.prepare(
			`DELETE FROM identities WHERE id = ? AND user_id = ?
			   AND (SELECT count(*) FROM identities WHERE user_id = ?) >= 2`
		)
			.bind(target.id, me.id, me.id)
			.run();
		if (!removed.meta.changes)
			throw errors.badRequest(
				'Link another sign-in method before removing this one.',
				'last_identity'
			);
		c.executionCtx.waitUntil(
			Promise.all([
				notify(c.env, {
					userId: me.id,
					type: 'provider_unlinked',
					target: 'settings:sign-in',
					text: `${PROVIDER_NAMES[target.provider]} was unlinked from your account`,
					url: '/settings/sign-in'
				}),
				sendProviderEmail(c.env, me.id, target.provider, 'unlinked')
			])
		);
		return c.json({ ok: true });
	});

	r.get('/me/sessions', async (c) => {
		const me = c.get('me');
		if (!me) throw errors.unauthorized();
		const rows = await c.get('db').all<{
			id: string;
			device: string | null;
			ip_city: string | null;
			last_seen: number;
			created_at: number;
		}>('SELECT id, device, ip_city, last_seen, created_at FROM sessions WHERE user_id = ? AND expires_at > ? ORDER BY last_seen DESC LIMIT 50', me.id, Date.now());
		return c.json({
			sessions: rows.map((s) => ({
				id: s.id,
				device: s.device,
				city: s.ip_city,
				lastSeen: s.last_seen,
				createdAt: s.created_at,
				current: s.id === me.sessionId
			}))
		});
	});

	// "Sign out everywhere else": every session except the one making this request.
	r.delete('/me/sessions', async (c) => {
		const me = c.get('me');
		if (!me) throw errors.unauthorized();
		const res = await c
			.get('db')
			.run('DELETE FROM sessions WHERE user_id = ? AND id != ?', me.id, me.sessionId);
		return c.json({ ok: true, signedOut: res.meta.changes ?? 0 });
	});

	r.delete('/me/sessions/:id', async (c) => {
		const me = c.get('me');
		if (!me) throw errors.unauthorized();
		const res = await c
			.get('db')
			.run('DELETE FROM sessions WHERE id = ? AND user_id = ?', c.req.param('id'), me.id);
		if (!res.meta.changes) throw errors.notFound();
		return c.json({ ok: true });
	});

	r.patch('/me/prefs', async (c) => {
		const me = c.get('me');
		if (!me) throw errors.unauthorized();
		const body = await jsonBody(c.req.raw);
		const next: UserPrefs = { ...me.prefs };
		const sets: string[] = [];
		const params: unknown[] = [];
		if ('swearMask' in body) {
			if (typeof body.swearMask !== 'boolean') throw errors.badRequest();
			if (!body.swearMask && !canTurnOffSwearMasking(me))
				throw errors.forbidden('Swear masking stays on for this account.');
			next.swearMask = body.swearMask;
		}
		if ('theme' in body) {
			if (typeof body.theme !== 'string' || !(THEMES as readonly string[]).includes(body.theme))
				throw errors.badRequest();
			sets.push('theme = ?');
			params.push(body.theme);
		}
		if ('quietHours' in body) {
			const q = body.quietHours as { enabled?: unknown; start?: unknown; end?: unknown };
			const hhmm = /^([01]\d|2[0-3]):[0-5]\d$/;
			if (
				!q ||
				typeof q.enabled !== 'boolean' ||
				typeof q.start !== 'string' ||
				typeof q.end !== 'string' ||
				!hhmm.test(q.start) ||
				!hhmm.test(q.end)
			) {
				throw errors.badRequest();
			}
			next.quietHours = { enabled: q.enabled, start: q.start, end: q.end };
		}
		// Checkpoints 4 and 5: optional, adults only, recorded when given and when withdrawn.
		const consentChanges: D1PreparedStatement[] = [];
		for (const [key, type] of [
			['showMature', 'mature_content'],
			['personalise', 'personalisation']
		] as const) {
			if (!(key in body)) continue;
			if (typeof body[key] !== 'boolean') throw errors.badRequest();
			if (body[key] && me.ageBand !== '18+')
				throw errors.forbidden('That setting is for adults only.');
			if ((me.prefs[key] === true) !== body[key])
				consentChanges.push(
					await consentStatement(c.env, c.req.raw, me.id, type, body[key] ? 'given' : 'withdrawn')
				);
			next[key] = body[key];
		}
		if ('gifsOnTap' in body) {
			if (typeof body.gifsOnTap !== 'boolean') throw errors.badRequest();
			next.gifsOnTap = body.gifsOnTap;
		}
		if ('bundlePush' in body) {
			if (typeof body.bundlePush !== 'boolean') throw errors.badRequest();
			next.bundlePush = body.bundlePush;
		}
		sets.push('prefs = ?', 'updated_at = ?');
		params.push(JSON.stringify(next), Date.now());
		await c.env.DB.batch([
			c.env.DB.prepare(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`).bind(...params, me.id),
			...consentChanges
		]);
		return c.json({ prefs: next });
	});

	r.get('/me/interests', async (c) => {
		const me = c.get('me');
		if (!me) throw errors.unauthorized();
		const rows = await c
			.get('db')
			.all<{ topic: string }>('SELECT topic FROM interests WHERE user_id = ?', me.id);
		return c.json({
			interests: rows.map((r) => r.topic),
			topics: INTEREST_TOPICS,
			groups: INTEREST_GROUPS
		});
	});

	r.put('/me/interests', async (c) => {
		const me = c.get('me');
		if (!me) throw errors.unauthorized();
		const body = await jsonBody<{ interests?: unknown }>(c.req.raw);
		const list = body.interests;
		if (!Array.isArray(list) || !list.every((t) => typeof t === 'string' && isInterest(t)))
			throw errors.badRequest();
		const topics = [...new Set(list as string[])];
		if (topics.length < 3) throw errors.badRequest('Pick at least 3 interests.', 'interests_min');
		if (topics.length > INTERESTS_MAX)
			throw errors.badRequest(`Pick up to ${INTERESTS_MAX} interests.`, 'interests_max');
		// Kept topics keep their learned weight; removed ones go, new ones start at 1.
		await c.env.DB.batch([
			c.env.DB.prepare(
				`DELETE FROM interests WHERE user_id = ? AND topic NOT IN (${topics.map(() => '?').join(',')})`
			).bind(me.id, ...topics),
			...topics.map((t) =>
				c.env.DB.prepare('INSERT OR IGNORE INTO interests (user_id, topic) VALUES (?, ?)').bind(
					me.id,
					t
				)
			)
		]);
		return c.json({ interests: topics });
	});

	return r;
}
