import { describe, expect, it } from 'vitest';
import { createApi } from '#lib/server/api/app.ts';

describe('GET /api/health', () => {
	it('returns ok', async () => {
		const res = await createApi().request('/api/health', {}, {} as Env);
		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({ ok: true, media: 'off', uploads: false });
	});
});

describe('API errors', () => {
	it('returns the standard error shape for unknown routes', async () => {
		const res = await createApi().request('/api/nope', {}, {} as Env);
		expect(res.status).toBe(404);
		expect(await res.json()).toEqual({
			error: { code: 'not_found', message: 'This page wandered off.' }
		});
	});
});
