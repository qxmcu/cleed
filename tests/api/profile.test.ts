// Portfolio profile tabs (build-spec › Portfolio profile): Builds (by score or newest), Posts and
// Feedback given (only on builds whose authors keep feedback public).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestEnv, settle, type TestEnv } from '../helpers/env.ts';
import { createUser } from '../helpers/fixtures.ts';
import { apiClient, type Call } from '../helpers/api.ts';

let env: TestEnv;
let dispose: () => Promise<void>;
let api: Call;
beforeAll(async () => {
	({ env, dispose } = await createTestEnv());
	api = apiClient(env);
});
afterAll(() => dispose());

describe('profile tabs', () => {
	it('builds, posts and public feedback given', async () => {
		const owner = await createUser(env, { isBuilder: true });
		const reviewer = await createUser(env);
		const res = await api('POST', '/posts', {
			cookie: owner.cookie,
			body: {
				type: 'build',
				flair: 'show_and_tell',
				body: 'A tea timer.',
				contentAck: true,
				build: { name: 'Kettle', oneLiner: 'Tea', status: 'wip', links: {}, stack: ['svelte'] }
			}
		});
		await settle(env);
		const id = (await res.data()).id as string;
		await api('POST', `/builds/${id}/feedback`, {
			cookie: reviewer.cookie,
			body: { idea: 4, design: 4, execution: 4, usefulness: 4, wouldUse: 'yes' }
		});
		await settle(env);

		const builds = await (await api('GET', `/users/${owner.handle}/builds?sort=newest`)).data();
		expect(builds.items.map((b: { name: string }) => b.name)).toEqual(['Kettle']);
		const fb = await api('GET', `/users/${reviewer.handle}/feedback`);
		expect(fb.status).toBe(200);
		expect((await fb.data()).items[0]).toMatchObject({ build: { name: 'Kettle' }, average: 4 });

		await api('PATCH', `/builds/${id}`, { cookie: owner.cookie, body: { feedbackPrivate: true } });
		expect((await (await api('GET', `/users/${reviewer.handle}/feedback`)).data()).items).toEqual(
			[]
		);

		const posts = await api('GET', `/users/${owner.handle}/posts`);
		expect(posts.status).toBe(200);
		expect((await api('GET', '/users/nobody_here/builds')).status).toBe(404);
	});
});
