// Group chat routes (docs/last-minute-add-ons.md, item 6). Messages, reactions, read state,
// muting and reports use the /dm/:id routes; these cover creating and running a group.
import { Hono } from 'hono';
import type { ApiEnv } from './app.ts';
import { jsonBody } from './app.ts';
import { errors } from '../errors.ts';
import { enforceWriteLimit } from '../ratelimit.ts';
import { requireWriter } from '../permissions.ts';
import * as groups from '../dm/groups.ts';

const ID = /^[0-9A-HJKMNP-TV-Z]{26}$/;
const id = (raw: string) => {
	if (!ID.test(raw)) throw errors.notFound();
	return raw;
};

const signedIn = (me: ApiEnv['Variables']['me']) => {
	if (!me) throw errors.unauthorized();
	return me;
};

export function groupRoutes() {
	const r = new Hono<ApiEnv>();
	r.use('/groups/*', async (c, next) => {
		c.header('cache-control', 'private, no-store');
		await next();
	});
	const wait =
		(c: { executionCtx: { waitUntil(p: Promise<unknown>): void } }) => (p: Promise<unknown>) =>
			c.executionCtx.waitUntil(p);

	r.post('/groups', async (c) => {
		const me = requireWriter(c.get('me'));
		await enforceWriteLimit(c.env, me);
		return c.json(
			await groups.createGroup(c.env, c.get('db'), me, await jsonBody(c.req.raw), wait(c)),
			201
		);
	});
	r.get('/groups/:id/members', async (c) =>
		c.json(
			await groups.groupMembers(c.get('db'), requireWriter(c.get('me')), id(c.req.param('id')))
		)
	);
	r.post('/groups/:id/members', async (c) => {
		const me = requireWriter(c.get('me'));
		await enforceWriteLimit(c.env, me);
		return c.json(
			await groups.addMembers(
				c.env,
				c.get('db'),
				me,
				id(c.req.param('id')),
				await jsonBody(c.req.raw),
				wait(c)
			)
		);
	});
	r.delete('/groups/:id/members/:user', async (c) =>
		c.json(
			await groups.removeMember(
				c.env,
				c.get('db'),
				requireWriter(c.get('me')),
				id(c.req.param('id')),
				id(c.req.param('user')),
				wait(c)
			)
		)
	);
	r.put('/groups/:id/members/:user/role', async (c) => {
		const body = await jsonBody<{ role?: unknown }>(c.req.raw);
		return c.json(
			await groups.setMemberRole(
				c.env,
				c.get('db'),
				requireWriter(c.get('me')),
				id(c.req.param('id')),
				id(c.req.param('user')),
				body.role
			)
		);
	});
	r.put('/groups/:id/name', async (c) => {
		const body = await jsonBody<{ name?: unknown }>(c.req.raw);
		return c.json(
			await groups.renameGroup(
				c.env,
				c.get('db'),
				requireWriter(c.get('me')),
				id(c.req.param('id')),
				body.name,
				wait(c)
			)
		);
	});
	r.post('/groups/:id/join', async (c) => {
		const me = requireWriter(c.get('me'));
		await enforceWriteLimit(c.env, me);
		return c.json(await groups.joinGroup(c.env, c.get('db'), me, id(c.req.param('id')), wait(c)));
	});
	for (const [path, accept] of [
		['accept', true],
		['decline', false]
	] as const)
		r.post(`/groups/:id/${path}`, async (c) =>
			c.json(
				await groups.answerInvite(
					c.env,
					c.get('db'),
					// Declining needs only a sign-in, so a member in cool-off can still say no (7·L11).
					accept ? requireWriter(c.get('me')) : signedIn(c.get('me')),
					id(c.req.param('id')),
					accept,
					wait(c)
				)
			)
		);
	r.post('/groups/:id/leave', async (c) =>
		c.json(
			await groups.leaveGroup(
				c.env,
				c.get('db'),
				// Anyone signed in can leave, cool-off or not (7·L11).
				signedIn(c.get('me')),
				id(c.req.param('id')),
				wait(c)
			)
		)
	);
	return r;
}
