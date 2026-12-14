// /api/follow, /api/block, /api/mute (build-spec › API › Social).
import { Hono, type Context } from 'hono';
import type { ApiEnv } from './app.ts';
import { jsonBody } from './app.ts';
import { ApiError, errors } from '../errors.ts';
import { requireWriter } from '../permissions.ts';
import { notify } from '../notify/notify.ts';
import { onBlock } from '../dm/service.ts';

const TYPES = ['user', 'hub', 'community'] as const;

/** Follower and following counters shown on profiles (no COUNT on read). */
const followCounts = (env: Env, follower: string, followee: string, d: number) =>
	env.DB.batch([
		env.DB.prepare(
			'UPDATE users SET following_count = MAX(0, following_count + ?) WHERE id = ?'
		).bind(d, follower),
		env.DB.prepare(
			'UPDATE users SET follower_count = MAX(0, follower_count + ?) WHERE id = ?'
		).bind(d, followee)
	]);

export function socialRoutes() {
	const r = new Hono<ApiEnv>();

	const follow = async (c: Context<ApiEnv>, on: boolean) => {
		const me = requireWriter(c.get('me'));
		const body = await jsonBody<{ type?: unknown; id?: unknown }>(c.req.raw);
		const type = body.type;
		const id = body.id;
		if (
			typeof type !== 'string' ||
			!(TYPES as readonly string[]).includes(type) ||
			typeof id !== 'string'
		)
			throw errors.badRequest();
		if (type === 'user' && id === me.id)
			throw errors.badRequest("You can't follow yourself.", 'self');
		const db = c.get('db');
		const table =
			type === 'user'
				? "users WHERE id = ? AND status = 'active'"
				: type === 'hub'
					? 'hubs WHERE id = ? AND archived = 0'
					: 'communities WHERE id = ? AND archived = 0';
		if (!(await db.first(`SELECT 1 FROM ${table}`, id))) throw errors.notFound();
		// Someone who blocked you can't be followed (L10).
		if (
			on &&
			type === 'user' &&
			(await db.first('SELECT 1 FROM blocks WHERE user_id = ? AND blocked_id = ?', id, me.id))
		)
			throw new ApiError(403, 'blocked', 'You can’t follow this member.');
		if (on) {
			const res = await db.run(
				'INSERT OR IGNORE INTO follows (follower_id, followee_type, followee_id) VALUES (?, ?, ?)',
				me.id,
				type,
				id
			);
			if (type === 'user' && res.meta.changes) await followCounts(c.env, me.id, id, 1);
			// Unfollow then follow again doesn't ring the bell again within a week.
			const fresh =
				type === 'user' && res.meta.changes
					? (
							await db.run(
								`INSERT INTO counters (key, value) VALUES (?1, ?2)
								 ON CONFLICT (key) DO UPDATE SET value = excluded.value WHERE counters.value < ?3`,
								`follow_notified:${me.id}:${id}`,
								Date.now(),
								Date.now() - 7 * 86_400_000
							)
						).meta.changes
					: 0;
			if (type === 'user' && fresh) {
				c.executionCtx.waitUntil(
					notify(c.env, {
						userId: id,
						type: 'follow',
						actorId: me.id,
						target: `user:${me.handle}`,
						groupKey: 'follow',
						text: `${me.displayName} followed you`,
						url: `/@${me.handle}`
					})
				);
			}
		} else {
			const res = await db.run(
				'DELETE FROM follows WHERE follower_id = ? AND followee_type = ? AND followee_id = ?',
				me.id,
				type,
				id
			);
			if (type === 'user' && res.meta.changes) await followCounts(c.env, me.id, id, -1);
		}
		return c.json({ following: on });
	};
	r.post('/follow', (c) => follow(c, true));
	r.delete('/follow', (c) => follow(c, false));

	const pair =
		(table: 'blocks' | 'mutes', col: 'blocked_id' | 'muted_id') => async (c: Context<ApiEnv>) => {
			const me = requireWriter(c.get('me'));
			const other = c.req.param('userId') ?? '';
			if (other === me.id) throw errors.badRequest();
			const db = c.get('db');
			if (!(await db.first('SELECT 1 FROM users WHERE id = ?', other))) throw errors.notFound();
			const kind =
				table === 'mutes'
					? c.req.query('kind') === 'hide_comments'
						? 'hide_comments'
						: 'mute'
					: null;
			if (c.req.method === 'POST') {
				if (kind)
					await db.run(
						`INSERT OR IGNORE INTO mutes (user_id, muted_id, kind) VALUES (?, ?, ?)`,
						me.id,
						other,
						kind
					);
				else
					await db.run(
						`INSERT OR IGNORE INTO blocks (user_id, blocked_id) VALUES (?, ?)`,
						me.id,
						other
					);
				if (table === 'blocks') {
					// Blocking ends follows both ways; each removed follow lowers the counts (M4).
					for (const [a, b] of [
						[me.id, other],
						[other, me.id]
					] as const) {
						const res = await db.run(
							"DELETE FROM follows WHERE follower_id = ? AND followee_type = 'user' AND followee_id = ?",
							a,
							b
						);
						if (res.meta.changes) await followCounts(c.env, a, b, -1);
					}
					// Blocking stops direct messages both ways and closes any open chat sockets.
					c.executionCtx.waitUntil(onBlock(c.env, db, me.id, other));
				}
			} else if (kind) {
				await db.run(
					'DELETE FROM mutes WHERE user_id = ? AND muted_id = ? AND kind = ?',
					me.id,
					other,
					kind
				);
			} else {
				await db.run(`DELETE FROM ${table} WHERE user_id = ? AND ${col} = ?`, me.id, other);
			}
			return c.json({ ok: true });
		};
	r.post('/block/:userId', pair('blocks', 'blocked_id'));
	r.delete('/block/:userId', pair('blocks', 'blocked_id'));
	r.post('/mute/:userId', pair('mutes', 'muted_id'));
	r.delete('/mute/:userId', pair('mutes', 'muted_id'));
	return r;
}
