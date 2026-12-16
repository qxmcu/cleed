// /api feedback forms (build-spec › API › Feedback forms): the author's forms, the public form
// and its answers, the AI report and its view-only share link.
import { Hono } from 'hono';
import type { ApiEnv } from './app.ts';
import { jsonBody } from './app.ts';
import {
	createForm,
	deleteForm,
	deleteResponse,
	getMyForm,
	getPublicForm,
	listMyForms,
	makeReport,
	patchForm,
	respond,
	shareReport,
	sharedReport
} from '../forms/forms.ts';

export function formRoutes() {
	const r = new Hono<ApiEnv>();
	const noStore = { 'cache-control': 'private, no-store' };

	r.get('/forms', async (c) => c.json(await listMyForms(c.env, c.get('me')), 200, noStore));
	r.post('/forms', async (c) =>
		c.json(await createForm(c.env, c.get('me'), await jsonBody(c.req.raw)), 201)
	);
	r.get('/forms/:id', async (c) =>
		c.json(
			await getMyForm(c.env, c.get('me'), c.req.param('id'), c.req.query('cursor') ?? null),
			200,
			noStore
		)
	);
	r.patch('/forms/:id', async (c) =>
		c.json(await patchForm(c.env, c.get('me'), c.req.param('id'), await jsonBody(c.req.raw)))
	);
	r.delete('/forms/:id', async (c) =>
		c.json(await deleteForm(c.env, c.get('me'), c.req.param('id')))
	);
	r.delete('/forms/:id/responses/:rid', async (c) =>
		c.json(await deleteResponse(c.env, c.get('me'), c.req.param('id'), c.req.param('rid')))
	);
	r.post('/forms/:id/report', async (c) =>
		c.json(await makeReport(c.env, c.get('me'), c.req.param('id')), 201)
	);
	r.put('/forms/:id/report/share', async (c) => {
		const body = await jsonBody<{ shared?: unknown }>(c.req.raw);
		return c.json(await shareReport(c.env, c.get('me'), c.req.param('id'), body.shared === true));
	});

	r.get('/f/:slug', async (c) =>
		c.json(await getPublicForm(c.env, c.get('me'), c.req.param('slug')), 200, noStore)
	);
	r.post('/f/:slug/responses', async (c) =>
		c.json(
			await respond(c.env, c.req.raw, c.get('me'), c.req.param('slug'), await jsonBody(c.req.raw)),
			201
		)
	);
	r.get('/r/:token', async (c) =>
		c.json(await sharedReport(c.env, c.req.param('token')), 200, {
			'cache-control': 'private, no-store',
			'x-robots-tag': 'noindex'
		})
	);
	return r;
}
