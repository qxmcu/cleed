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
		const already = await c
			.get('db')
			.first(
				"SELECT 1 FROM reports WHERE reporter_id = ? AND target = ? AND status = 'open'",
				me.id,
				target
			);
		if (!already) {
			await c
				.get('db')
				.run(
					'INSERT INTO reports (id, reporter_id, target, reason, note) VALUES (?, ?, ?, ?, ?)',
					ulid(),
					me.id,
					target,
					reason.id === 'community_rule' && typeof body.ruleId === 'string'
						? `community_rule:${body.ruleId.slice(0, 40)}`
						: reason.id,
					note || null
				);
		}
		return c.json({ ok: true }, 201);
	});
	return r;
}
