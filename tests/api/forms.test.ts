// Feedback forms (build-spec › Feedback forms): only a build's author makes forms for it; anyone
// with the link answers (visitors pass Turnstile, members answer once); the author sees answers
// without names, tallies and an AI report in a fixed template, and can share the report through
// a view-only link they can turn off. Member answers go with their account.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestEnv, type TestEnv } from '../helpers/env.ts';
import { count, createUser, type Fixture } from '../helpers/fixtures.ts';
import { apiClient, type Call } from '../helpers/api.ts';
import { ulid } from '#lib/shared/ulid.ts';
import { wipeStatements } from '#lib/server/account.ts';

let env: TestEnv;
let dispose: () => Promise<void>;
let call: Call;
let author: Fixture;
let other: Fixture;
beforeAll(async () => {
	({ env, dispose } = await createTestEnv());
	call = apiClient(env);
	author = await createUser(env);
	other = await createUser(env);
});
afterAll(() => dispose());

let n = 0;
async function build(owner: Fixture, opts: { type?: string; status?: string } = {}) {
	n += 1;
	const id = ulid(Date.now() + n);
	const now = Date.now();
	await env.DB.prepare(
		`INSERT INTO posts (id, author_id, type, title, body, body_masked, body_html, body_html_masked, flair,
		                    last_activity_at, created_at, slug, status)
		 VALUES (?, ?, ?, ?, 'Body', 'Body', '<p>Body</p>', '<p>Body</p>', 'show_and_tell', ?, ?, 'tally', ?)`
	)
		.bind(id, owner.id, opts.type ?? 'build', `Tally ${n}`, now, now, opts.status ?? 'live')
		.run();
	if ((opts.type ?? 'build') === 'build')
		await env.DB.prepare(
			`INSERT INTO builds (post_id, name, one_liner, links) VALUES (?, ?, 'A habit tracker', '{}')`
		)
			.bind(id, `Tally ${n}`)
			.run();
	return id;
}

const QUESTIONS = [
	{ type: 'rating', label: 'How useful is it?', required: true },
	{ type: 'long', label: 'What did you like?' },
	{ type: 'multi', label: 'What should be fixed?', options: ['Speed', 'Design', 'Bugs'] }
];

async function makeForm(buildId: string, over: Record<string, unknown> = {}) {
	const res = await call('POST', '/forms', {
		cookie: author.cookie,
		body: { buildId, title: 'Tally feedback', intro: 'Thanks!', questions: QUESTIONS, ...over }
	});
	expect(res.status).toBe(201);
	return (await res.data()) as { id: string; slug: string; url: string };
}

const answer = (slug: string, answers: unknown, opts: { cookie?: string; token?: string } = {}) =>
	call('POST', `/f/${slug}/responses`, {
		cookie: opts.cookie,
		body: { answers, ...(opts.token ? { turnstileToken: opts.token } : {}) }
	});

describe('making a form', () => {
	it('only the build’s author, only for a live build, three forms a build', async () => {
		const b = await build(author);
		expect(
			(await call('POST', '/forms', { body: { buildId: b, title: 'x', questions: QUESTIONS } }))
				.status
		).toBe(401);
		expect(
			(
				await call('POST', '/forms', {
					cookie: other.cookie,
					body: { buildId: b, title: 'Not mine', questions: QUESTIONS }
				})
			).status
		).toBe(403);
		const post = await build(author, { type: 'post' });
		expect(
			(
				await call('POST', '/forms', {
					cookie: author.cookie,
					body: { buildId: post, title: 'A post', questions: QUESTIONS }
				})
			).status
		).toBe(404);
		const bad = await call('POST', '/forms', {
			cookie: author.cookie,
			body: {
				buildId: b,
				title: 'Bad',
				questions: [{ type: 'single', label: 'x', options: ['a'] }]
			}
		});
		expect(bad.status).toBe(400);
		expect((await bad.data()).error.message).toBe('Question 1 needs 2 to 8 options.');

		const made = await makeForm(b);
		expect(made.url).toBe(`/f/${made.slug}`);
		expect(made.slug).toMatch(/^[A-Za-z0-9_-]{12}$/);
		await makeForm(b);
		await makeForm(b);
		const fourth = await call('POST', '/forms', {
			cookie: author.cookie,
			body: { buildId: b, title: 'Fourth', questions: QUESTIONS }
		});
		expect(fourth.status).toBe(409);

		const mine = await (await call('GET', '/forms', { cookie: author.cookie })).data();
		expect(mine.items.filter((f: { buildId: string }) => f.buildId === b)).toHaveLength(3);
	});
});

describe('answering', () => {
	it('anyone with the link can see it; visitors pass a human check, members answer once', async () => {
		const b = await build(author);
		const { slug, id } = await makeForm(b);

		const pub = await (await call('GET', `/f/${slug}`)).data();
		expect(pub).toMatchObject({
			title: 'Tally feedback',
			intro: 'Thanks!',
			status: 'open',
			build: { name: expect.stringMatching(/^Tally/), url: expect.stringMatching(/^\/b\//) },
			humanCheck: true
		});
		expect(pub.questions).toHaveLength(3);
		expect(pub).not.toHaveProperty('responseCount');

		// Visitors: no token or a failed check is refused; a passed check is accepted.
		expect((await answer(slug, { q1: 4 })).status).toBe(403);
		expect((await answer(slug, { q1: 4 }, { token: 'fail' })).status).toBe(403);
		expect((await answer(slug, { q1: 4, q2: 'Love the streaks' }, { token: 'ok' })).status).toBe(
			201
		);
		// Answers are checked against the form.
		const missing = await answer(slug, { q2: 'no rating' }, { token: 'ok' });
		expect(missing.status).toBe(400);
		expect((await missing.data()).error).toMatchObject({ code: 'invalid_answer', field: 'q1' });

		// Members need no check, answer once, and can't answer their own form.
		expect((await answer(slug, { q1: 5, q3: [0, 2] }, { cookie: other.cookie })).status).toBe(201);
		expect((await answer(slug, { q1: 5 }, { cookie: other.cookie })).status).toBe(409);
		expect((await answer(slug, { q1: 5 }, { cookie: author.cookie })).status).toBe(403);
		expect(
			(await (await call('GET', `/f/${slug}`, { cookie: other.cookie })).data()).answered
		).toBe(true);

		// Closed forms take no answers.
		expect(
			(await call('PATCH', `/forms/${id}`, { cookie: author.cookie, body: { status: 'closed' } }))
				.status
		).toBe(200);
		const closed = await answer(slug, { q1: 3 }, { token: 'ok' });
		expect(closed.status).toBe(409);
		expect((await closed.data()).error.message).toBe('This form is closed.');
	});

	it('a form disappears with its build', async () => {
		const b = await build(author);
		const { slug } = await makeForm(b);
		await env.DB.prepare("UPDATE posts SET status = 'deleted' WHERE id = ?").bind(b).run();
		expect((await call('GET', `/f/${slug}`)).status).toBe(404);
		expect((await answer(slug, { q1: 3 }, { token: 'ok' })).status).toBe(404);
	});
});

describe('the author’s view', () => {
	it('answers without names, tallies, removing an answer, and locked questions', async () => {
		const b = await build(author);
		const { slug, id } = await makeForm(b);
		const member = await createUser(env);
		await answer(slug, { q1: 5, q3: [0] }, { cookie: member.cookie });
		await answer(slug, { q1: 3, q2: 'Too slow to open', q3: [0, 2] }, { token: 'ok' });

		expect((await call('GET', `/forms/${id}`, { cookie: other.cookie })).status).toBe(404);
		const view = await (await call('GET', `/forms/${id}`, { cookie: author.cookie })).data();
		expect(view.form).toMatchObject({ id, slug, responseCount: 2, status: 'open' });
		expect(view.responses).toHaveLength(2);
		expect(JSON.stringify(view.responses)).not.toContain(member.id);
		expect(JSON.stringify(view.responses)).not.toContain(member.handle);
		expect(view.tallies[0]).toMatchObject({ id: 'q1', answered: 2, average: 4 });
		expect(view.tallies[2].counts.map((c: { count: number }) => c.count)).toEqual([2, 0, 1]);

		// Questions can't change once someone has answered; the title can.
		const locked = await call('PATCH', `/forms/${id}`, {
			cookie: author.cookie,
			body: { questions: [{ type: 'short', label: 'New' }] }
		});
		expect(locked.status).toBe(409);
		expect(
			(
				await call('PATCH', `/forms/${id}`, {
					cookie: author.cookie,
					body: { title: 'Renamed form' }
				})
			).status
		).toBe(200);

		const rid = view.responses[0].id;
		expect(
			(await call('DELETE', `/forms/${id}/responses/${rid}`, { cookie: other.cookie })).status
		).toBe(404);
		expect(
			(await call('DELETE', `/forms/${id}/responses/${rid}`, { cookie: author.cookie })).status
		).toBe(200);
		const after = await (await call('GET', `/forms/${id}`, { cookie: author.cookie })).data();
		expect(after.form.responseCount).toBe(1);
	});

	it('a member’s answers go when their account is deleted', async () => {
		const b = await build(author);
		const { slug, id } = await makeForm(b);
		const leaving = await createUser(env);
		await answer(slug, { q1: 2 }, { cookie: leaving.cookie });
		expect(await count(env, 'feedback_responses', 'form_id = ?', id)).toBe(1);
		await env.DB.batch(wipeStatements(env, leaving.id));
		expect(await count(env, 'feedback_responses', 'form_id = ?', id)).toBe(0);
	});
});

describe('AI report and sharing', () => {
	it('needs 3 answers, follows the template, and only regenerates with new answers', async () => {
		const b = await build(author);
		const { slug, id } = await makeForm(b);
		await answer(slug, { q1: 4, q2: 'Clean design' }, { token: 'ok' });
		await answer(slug, { q1: 2, q2: 'Setup is slow' }, { token: 'ok' });
		const early = await call('POST', `/forms/${id}/report`, { cookie: author.cookie });
		expect(early.status).toBe(409);
		expect((await early.data()).error.message).toBe('A report needs at least 3 answers.');

		await answer(slug, { q1: 5, q3: [1] }, { token: 'ok' });
		expect((await call('POST', `/forms/${id}/report`, { cookie: other.cookie })).status).toBe(404);
		const res = await call('POST', `/forms/${id}/report`, { cookie: author.cookie });
		expect(res.status).toBe(201);
		const report = await res.data();
		expect(report).toMatchObject({
			responseCount: 3,
			shareUrl: null,
			body: {
				summary: expect.any(String),
				liked: expect.any(Array),
				problems: expect.any(Array),
				fixes: expect.any(Array),
				nextSteps: expect.any(Array)
			}
		});
		expect(report.tallies[0]).toMatchObject({ id: 'q1', average: 3.7 });

		const again = await call('POST', `/forms/${id}/report`, { cookie: author.cookie });
		expect(again.status).toBe(409);
		expect((await again.data()).error.message).toBe('No new answers since the last report.');
	});

	it('a view-only link the author can turn off', async () => {
		const b = await build(author);
		const { slug, id } = await makeForm(b);
		for (const q1 of [1, 2, 3]) await answer(slug, { q1 }, { token: 'ok' });
		expect(
			(
				await call('PUT', `/forms/${id}/report/share`, {
					cookie: author.cookie,
					body: { shared: true }
				})
			).status
		).toBe(404); // no report yet
		await call('POST', `/forms/${id}/report`, { cookie: author.cookie });
		expect(
			(
				await call('PUT', `/forms/${id}/report/share`, {
					cookie: other.cookie,
					body: { shared: true }
				})
			).status
		).toBe(404);
		const on = await (
			await call('PUT', `/forms/${id}/report/share`, {
				cookie: author.cookie,
				body: { shared: true }
			})
		).data();
		expect(on.shareUrl).toMatch(/^\/r\/[A-Za-z0-9_-]{24}$/);
		const token = on.shareUrl.slice(3);

		const shared = await (await call('GET', `/r/${token}`)).data();
		expect(shared).toMatchObject({
			title: 'Tally feedback',
			build: { name: expect.stringMatching(/^Tally/) },
			responseCount: 3,
			body: { summary: expect.any(String) }
		});
		expect(JSON.stringify(shared)).not.toContain('"answers"');

		await call('PUT', `/forms/${id}/report/share`, {
			cookie: author.cookie,
			body: { shared: false }
		});
		expect((await call('GET', `/r/${token}`)).status).toBe(404);
	});
});

describe('data export', () => {
	it('lists the answers a member sent and the forms a builder made, never who answered', async () => {
		const maker = await createUser(env);
		const fan = await createUser(env);
		const b = await build(maker);
		const res = await call('POST', '/forms', {
			cookie: maker.cookie,
			body: { buildId: b, title: 'Export me', questions: QUESTIONS }
		});
		const { slug } = (await res.data()) as { slug: string };
		expect((await answer(slug, { q1: 4, q2: 'Nice' }, { cookie: fan.cookie })).status).toBe(201);
		expect((await answer(slug, { q1: 2 }, { token: 'ok' })).status).toBe(201);

		const exportOf = async (u: Fixture) => {
			await env.DB.prepare('UPDATE sessions SET reauth_at = ? WHERE user_id = ?')
				.bind(Date.now(), u.id)
				.run();
			const made = await (await call('POST', '/me/export', { cookie: u.cookie, body: {} })).data();
			return made.url.split('/').pop() as string;
		};
		const fanToken = await exportOf(fan);
		const sent = await (
			await call('GET', `/me/export/${fanToken}/form_answers`, { cookie: fan.cookie })
		).data();
		expect(sent.items).toHaveLength(1);
		expect(sent.items[0]).toMatchObject({ form: 'Export me' });
		expect(JSON.parse(sent.items[0].answers)).toEqual({ q1: 4, q2: 'Nice' });

		const makerToken = await exportOf(maker);
		const forms = await (
			await call('GET', `/me/export/${makerToken}/forms`, { cookie: maker.cookie })
		).data();
		expect(forms.items).toHaveLength(1);
		expect(forms.items[0].title).toBe('Export me');
		expect(forms.items[0].answers).toHaveLength(2);
		expect(JSON.stringify(forms.items)).not.toContain(fan.id);
	});
});
