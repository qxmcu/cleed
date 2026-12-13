// /api/reports: the report dialog (build-spec › Report dialog). Reports go to the queue;
// reviewing them belongs to the moderation phase.
import { Hono } from 'hono';
import type { ApiEnv } from './app.ts';
import { jsonBody } from './app.ts';
import { errors } from '../errors.ts';
import { requireWriter } from '../permissions.ts';
import { enforceWriteLimit } from '../ratelimit.ts';
import { REPORT_REASONS } from '../../shared/reports.ts';
import { ulid } from '../../shared/ulid.ts';
import { notifyModerators } from '../moderation/alerts.ts';

/** Reports that sort to the top of the queue (reporter under 18, or the most harmful kinds). */
export const URGENT_REASONS = new Set([
	'self_harm',
	'doxxing',
	'malware',
	'sexual',
	'harassment',
	'grooming'
]);

export function reportRoutes() {
	const r = new Hono<ApiEnv>();
	r.post('/reports', async (c) => {
		const me = requireWriter(c.get('me'));
		await enforceWriteLimit(c.env, me);
		const body = await jsonBody<{
			target?: unknown;
			reason?: unknown;
			note?: unknown;
			ruleId?: unknown;
		}>(c.req.raw);
		const target = typeof body.target === 'string' ? body.target : '';
		const m = /^(post|comment|user|community|feedback|career):([0-9A-Za-z_-]{1,40})$/.exec(target);
		if (!m) throw errors.badRequest();
		const reason = REPORT_REASONS.find((x) => x.id === body.reason);
		if (!reason) throw errors.badRequest('Pick a reason.', 'reason_required');
		if (reason.id === 'fake_role' && m[1] !== 'user' && m[1] !== 'career')
			throw errors.badRequest();
		const note = typeof body.note === 'string' ? body.note.trim().slice(0, 500) : '';
		const table = {
			post: 'posts',
			comment: 'comments',
			user: 'users',
			community: 'communities',
			feedback: 'feedback',
			career: 'career_entries'
		}[m[1] as 'post'];
		if (!(await c.get('db').first(`SELECT 1 FROM ${table} WHERE id = ?`, m[2])))
			throw errors.notFound();
		const db = c.get('db');
		const community =
			m[1] === 'post'
				? await db.first<{ community_id: string | null }>(
						'SELECT community_id FROM posts WHERE id = ?',
						m[2]
					)
				: m[1] === 'comment'
					? await db.first<{ community_id: string | null }>(
							'SELECT p.community_id FROM comments c JOIN posts p ON p.id = c.post_id WHERE c.id = ?',
							m[2]
						)
					: null;
		// A verified past report is stronger evidence than account age or reputation alone.
		const trusted = !!(await db.first(
			`SELECT 1 FROM reports r WHERE r.reporter_id = ? AND r.status = 'actioned' AND EXISTS (
				SELECT 1 FROM moderation_actions a WHERE a.target = r.target AND a.created_at >= r.created_at
				AND a.actor_id IS NOT NULL AND a.action IN ('remove','ban_a','ban_b','emergency_hide')
				AND (a.appeal_status IS NULL OR a.appeal_status = 'upheld')
			) LIMIT 1`,
			me.id
		));
		const now = Date.now();
		const id = ulid(now);
		const inserted = c.env.DB.prepare(
			`INSERT INTO reports (id, reporter_id, target, reason, note, community_id, weight, priority, created_at)
			 SELECT ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE NOT EXISTS (
				SELECT 1 FROM reports WHERE reporter_id = ? AND target = ? AND status = 'open'
			 )`
		).bind(
			id,
			me.id,
			target,
			reason.id === 'community_rule' && typeof body.ruleId === 'string'
				? `community_rule:${body.ruleId.slice(0, 40)}`
				: reason.id,
			note || null,
			community?.community_id ?? null,
			trusted ? 2 : 1,
			me.ageBand === '14-17' || URGENT_REASONS.has(reason.id) ? 1 : 0,
			now,
			me.id,
			target
		);
		let written: D1Result | undefined;
		if (reason.id === 'spam' && trusted && (m[1] === 'post' || m[1] === 'comment')) {
			const contentTable = m[1] === 'post' ? 'posts' : 'comments';
			[written] = await c.env.DB.batch([
				inserted,
				c.env.DB.prepare(
					`UPDATE ${contentTable} SET status = 'held', moderation_version = moderation_version + 1
					 WHERE id = ? AND author_id != ? AND status = 'live' AND EXISTS (SELECT 1 FROM reports WHERE id = ?)
					 AND (SELECT count(DISTINCT reporter_id) FROM reports
						WHERE target = ? AND status = 'open' AND reason = 'spam' AND weight >= 2 AND reporter_id != ${contentTable}.author_id) >= 3`
				).bind(m[2], me.id, id, target)
			]);
		} else written = await inserted.run();
		// Moderators hear about each new report (bell, push, Telegram); repeats aren't re-sent.
		if (written?.meta.changes)
			c.executionCtx.waitUntil(
				notifyModerators(c.env, {
					target,
					communityId: community?.community_id ?? null,
					reporterId: me.id
				}).catch((e) =>
					console.error(
						JSON.stringify({ level: 'error', event: 'report_alert', message: String(e) })
					)
				)
			);

		return c.json({ ok: true }, 201);
	});
	return r;
}
