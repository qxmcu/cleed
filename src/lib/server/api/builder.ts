// /api/builder: the member's Builder tier and any manual-queue request.
import { Hono } from 'hono';
import type { ApiEnv } from './app.ts';
import { errors } from '../errors.ts';

export function builderRoutes() {
	const r = new Hono<ApiEnv>();
	r.get('/builder/status', async (c) => {
		const me = c.get('me');
		if (!me) throw errors.unauthorized();
		const req = await c
			.get('db')
			.first<{ status: string; post_id: string | null; created_at: number }>(
				'SELECT status, post_id, created_at FROM builder_requests WHERE user_id = ? ORDER BY created_at DESC LIMIT 1',
				me.id
			);
		return c.json({
			isBuilder: me.isBuilder,
			request: req ? { status: req.status, postId: req.post_id, createdAt: req.created_at } : null
		});
	});
	return r;
}
