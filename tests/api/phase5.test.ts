// Phase 5: teen sign-up and parental consent (Key user flow 2, checkpoint 6), Settings › Your
// data and export (flow 11, checkpoints 4, 5, 10, 11, 16), delete account (flow 12), the Terms
// updated block (checkpoint 15), grievances and copyright notices (checkpoints 13, 14) with
// escalation, and the transparency report.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seal } from '#lib/server/keys.ts';
import { decrypt } from '#lib/server/crypto.ts';
import { PENDING_COOKIE, type PendingIdentity } from '#lib/server/auth/oauth.ts';
import { expireRequests } from '#lib/server/consent/teen.ts';
import { wipeDueAccounts, DELETION_GRACE_MS, remindInactive } from '#lib/server/account.ts';
import { escalateGrievances } from '#lib/server/legal/grievances.ts';
import { ulid } from '#lib/shared/ulid.ts';
import { POLICY } from '#lib/shared/policy.ts';
import { createTestEnv, settle, type TestEnv } from '../helpers/env.ts';
import { count, createUser, type Fixture } from '../helpers/fixtures.ts';
import { apiClient, type Call } from '../helpers/api.ts';

let env: TestEnv;
let dispose: () => Promise<void>;
let api: Call;
beforeAll(async () => {
	({ env, dispose } = await createTestEnv());
	api = apiClient(env);
});
afterAll(() => dispose());

let seq = 9000;
const teenYear = () => `${new Date().getUTCFullYear() - 16}-01`;

async function pendingCookie(over: Partial<PendingIdentity> = {}) {
	seq += 1;
	const p: PendingIdentity = {
		provider: 'google',
		providerUserId: String(seq),
		handle: `teen${seq}`,
		name: 'Teen Maker',
		email: `teen${seq}@example.com`,
		emailVerified: true,
		token: null,
		next: '/',
		...over
	};
	return {
		p,
		cookie: `${PENDING_COOKIE}=${encodeURIComponent(await seal(env.DATA_KEY, PENDING_COOKIE, p, 30 * 60_000))}`
	};
}

const sessionCookie = (res: Response) =>
	res.headers
		.getSetCookie()
		.filter((c) => c.startsWith('__Host-cleed_session=') && !c.includes('Max-Age=0'))
		.map((c) => c.split(';')[0])
		.join('; ');

async function lastEmail(template: string) {
	const row = await env.DB.prepare(
		'SELECT to_email_enc, body, user_id FROM email_outbox WHERE template = ? ORDER BY rowid DESC LIMIT 1'
	)
		.bind(template)
		.first<{ to_email_enc: string; body: string; user_id: string | null }>();
	return row ? { ...row, to: await decrypt(row.to_email_enc, env.DATA_KEY) } : null;
}

const tokenFrom = (body: string) => /\/consent\/([A-Za-z0-9_-]+)/.exec(body)![1]!;

async function teenSignup(parent = 'parent@example.com') {
	const { cookie, p } = await pendingCookie();
	const handle = `teen_${++seq}`;
	const res = await api('POST', '/onboarding/1', {
		cookie,
		body: {
			birthYm: teenYear(),
			handle,
			displayName: 'Teen',
			terms: true,
			privacy: true,
			realDob: true,
			parentEmail: parent
		}
	});
	return { res, p, handle, cookie: sessionCookie(res) };
}

describe('teen sign-up and parent consent (flow 2)', () => {
	it('creates a read-only account and emails the parent a single-use link', async () => {
		const { res, handle, cookie } = await teenSignup();
		expect(res.status).toBe(201);
		expect((await res.data()).next).toBe('/consent/waiting');
		const user = await env.DB.prepare(
			'SELECT id, status, age_band, prefs, is_builder FROM users WHERE handle = ?'
		)
			.bind(handle)
			.first<{ id: string; status: string; age_band: string; prefs: string; is_builder: number }>();
		expect(user).toMatchObject({ status: 'awaiting_parent', age_band: '14-17', is_builder: 0 });
		expect(JSON.parse(user!.prefs).swearMask).toBe(true);
		const mail = await lastEmail('parent_consent_request');
		expect(mail?.to).toBe('parent@example.com');
		expect(mail?.body).toContain('expires in 7 days');

		// Read-only: posting is refused until the parent approves.
		const post = await api('POST', '/posts', {
			cookie,
			body: { type: 'post', title: 'Hi', body: 'Hello there', flair: 'ask' }
		});
		expect(post.status).toBe(403);
		expect((await post.data()).error.message).toContain('parent or guardian');

		const waiting = await (await api('GET', '/consent/waiting', { cookie })).data();
		expect(waiting.waiting.sentTo).toMatch(/^p•+@example\.com$/);
		expect(waiting.waiting.resendsLeft).toBe(3);
	});

	it("refuses the teen's own email as the parent's", async () => {
		const { cookie, p } = await pendingCookie();
		const res = await api('POST', '/onboarding/1', {
			cookie,
			body: {
				birthYm: teenYear(),
				handle: `teen_${++seq}`,
				displayName: 'Teen',
				terms: true,
				privacy: true,
				realDob: true,
				parentEmail: p.email
			}
		});
		expect(res.status).toBe(400);
		expect((await res.data()).error.code).toBe('parent_email_same');
	});

	it('approves with both boxes and verification, records the consent, and is single use', async () => {
		const { handle, cookie } = await teenSignup('mum@example.com');
		const token = tokenFrom((await lastEmail('parent_consent_request'))!.body);
		const view = await (await api('GET', `/consent/${token}`)).data();
		expect(view).toMatchObject({ state: 'open', handle });
		expect(JSON.stringify(view)).not.toContain('mum@');

		const missing = await api('POST', `/consent/${token}/approve`, {
			body: { guardian: true, consent: false, verification: { confirmed: true } }
		});
		expect((await missing.data()).error.code).toBe('consent_required');
		const unverified = await api('POST', `/consent/${token}/approve`, {
			body: { guardian: true, consent: true, verification: {} }
		});
		expect((await unverified.data()).error.code).toBe('verification_failed');

		const ok = await api('POST', `/consent/${token}/approve`, {
			body: { guardian: true, consent: true, verification: { confirmed: true } }
		});
		expect(ok.status).toBe(200);
		const user = await env.DB.prepare('SELECT id, status FROM users WHERE handle = ?')
			.bind(handle)
			.first<{ id: string; status: string }>();
		expect(user?.status).toBe('onboarding');
		const consent = await env.DB.prepare(
			"SELECT version, action, method FROM consents WHERE user_id = ? AND type = 'parent_consent'"
		)
			.bind(user!.id)
			.first();
		expect(consent).toEqual({ version: '1.0', action: 'given', method: 'stub_dev' });

		const again = await api('POST', `/consent/${token}/approve`, {
			body: { guardian: true, consent: true, verification: { confirmed: true } }
		});
		expect(again.status).toBe(409);
		expect((await (await api('GET', `/consent/${token}`)).data()).state).toBe('used');

		// Teen restrictions in onboarding step 2: no personalisation, no Mature, masking on.
		for (const extra of [
			{ personalisation: true },
			{ matureContent: true },
			{ swearMask: false }
		]) {
			const res = await api('POST', '/onboarding/2', {
				cookie,
				body: {
					interests: ['web', 'ai', 'mobile'],
					swearMask: true,
					...extra
				}
			});
			expect(res.status).toBe(403);
		}
	});

	it('declining deletes the account and tells the teen on their next visit', async () => {
		const { handle, p } = await teenSignup();
		const token = tokenFrom((await lastEmail('parent_consent_request'))!.body);
		const user = await env.DB.prepare('SELECT id FROM users WHERE handle = ?')
			.bind(handle)
			.first<{ id: string }>();
		expect((await api('POST', `/consent/${token}/decline`, { body: {} })).status).toBe(200);
		expect(await count(env, 'users', 'handle = ?', handle)).toBe(0);
		expect(await count(env, 'identities', 'provider_user_id = ?', p.providerUserId)).toBe(0);
		expect(await count(env, 'consent_outcomes', "outcome = 'declined'")).toBeGreaterThan(0);
		// Consent records outlive the account.
		expect(await count(env, 'consents', 'user_id = ?', user!.id)).toBeGreaterThan(0);
	});

	it('expires after 7 days and deletes the account', async () => {
		const { handle } = await teenSignup();
		await env.DB.prepare(
			`UPDATE parent_consent_requests SET expires_at = 1
			  WHERE teen_user_id = (SELECT id FROM users WHERE handle = ?)`
		)
			.bind(handle)
			.run();
		const res = await expireRequests(env);
		expect(res.expired).toBeGreaterThanOrEqual(1);
		expect(await count(env, 'users', 'handle = ?', handle)).toBe(0);
	});

	it('resends at most 3 times a day and the old link stops working', async () => {
		const { cookie } = await teenSignup();
		const first = tokenFrom((await lastEmail('parent_consent_request'))!.body);
		for (let i = 0; i < 3; i++)
			expect((await api('POST', '/consent/resend', { cookie, body: {} })).status).toBe(200);
		expect((await api('GET', `/consent/${first}`)).status).toBe(200);
		expect((await (await api('GET', `/consent/${first}`)).data()).state).toBe('invalid');
		const fourth = await api('POST', '/consent/resend', { cookie, body: {} });
		expect(fourth.status).toBe(429);
		const changed = await api('POST', '/consent/resend', {
			cookie,
			body: { email: 'dad@example.com' }
		});
		expect(changed.status).toBe(429);
	});

	it('keeps teen sign-up closed when the flag is off', async () => {
		env.TEEN_SIGNUP_ENABLED = 'false';
		try {
			const { res } = await teenSignup();
			expect(res.status).toBe(403);
			expect((await res.data()).error.code).toBe('teen_closed');
		} finally {
			env.TEEN_SIGNUP_ENABLED = 'true';
		}
	});
});

describe('teen restrictions everywhere', () => {
	it('refuses Mature and personalisation in Preferences, and hides Mature in search', async () => {
		const teen = await createUser(env, { ageBand: '14-17' });
		const adult = await createUser(env, { prefs: { showMature: true } });
		for (const body of [{ showMature: true }, { personalise: true }, { swearMask: false }])
			expect((await api('PATCH', '/me/prefs', { cookie: teen.cookie, body })).status).toBe(403);
		const id = ulid();
		const now = Date.now();
		await env.DB.prepare(
			`INSERT INTO posts (id, author_id, type, title, body, body_masked, flair, slug, last_activity_at, created_at, is_mature)
			 VALUES (?, ?, 'post', 'Zanzibarquux mature', 'Body text', 'Body text', 'ask', 'z', ?, ?, 1)`
		)
			.bind(id, adult.id, now, now)
			.run();
		const asTeen = await (
			await api('GET', '/search?q=zanzibarquux&type=posts', { cookie: teen.cookie })
		).data();
		expect(asTeen.posts).toHaveLength(0);
		const asAdult = await (
			await api('GET', '/search?q=zanzibarquux&type=posts', { cookie: adult.cookie })
		).data();
		expect(asAdult.posts).toHaveLength(1);
	});
});

async function reauth(user: Fixture) {
	await env.DB.prepare('UPDATE sessions SET reauth_at = ? WHERE user_id = ?')
		.bind(Date.now(), user.id)
		.run();
}

describe('Your data and export (flow 11)', () => {
	it('needs a fresh sign-in, sends a 7-day link to the bell and email, and serves only the owner', async () => {
		const me = await createUser(env);
		const other = await createUser(env);
		const before = await api('POST', '/me/export', { cookie: me.cookie, body: {} });
		expect(before.status).toBe(403);
		expect((await before.data()).error.code).toBe('reauth_required');
		await reauth(me);
		const res = await api('POST', '/me/export', { cookie: me.cookie, body: {} });
		expect(res.status).toBe(201);
		const { url, expiresAt } = await res.data();
		expect(expiresAt - Date.now()).toBeGreaterThan(6.9 * 86_400_000);
		await settle(env);
		expect(await count(env, 'notifications', "user_id = ? AND type = 'export_ready'", me.id)).toBe(
			1
		);
		expect((await lastEmail('export_ready'))?.body).toContain(url);
		expect(
			await count(
				env,
				'consents',
				"user_id = ? AND type = 'account_action' AND method = 'export'",
				me.id
			)
		).toBe(1);

		const token = url.split('/').pop();
		const profile = await (
			await api('GET', `/me/export/${token}/profile`, { cookie: me.cookie })
		).data();
		expect(profile.items[0].user.handle).toBe(me.handle);
		expect((await api('GET', `/me/export/${token}/posts`, { cookie: other.cookie })).status).toBe(
			404
		);
		expect((await api('POST', '/me/export', { cookie: me.cookie, body: {} })).status).toBe(429);

		await env.DB.prepare('UPDATE data_exports SET expires_at = 1 WHERE user_id = ?')
			.bind(me.id)
			.run();
		expect((await api('GET', `/me/export/${token}/posts`, { cookie: me.cookie })).status).toBe(410);
	});

	it('records optional consents with their version and withdraws them as easily', async () => {
		const me = await createUser(env);
		await api('PATCH', '/me/prefs', { cookie: me.cookie, body: { personalise: true } });
		let data = await (await api('GET', '/me/data', { cookie: me.cookie })).data();
		const p = data.consents.find((c: { type: string }) => c.type === 'personalisation');
		expect(p).toMatchObject({ version: '1.0', active: true, withdrawable: true });
		const w = await api('POST', '/me/consents/personalisation/withdraw', {
			cookie: me.cookie,
			body: {}
		});
		expect(w.status).toBe(200);
		data = await (await api('GET', '/me/data', { cookie: me.cookie })).data();
		expect(data.consents.find((c: { type: string }) => c.type === 'personalisation').active).toBe(
			false
		);
		const prefs = await env.DB.prepare('SELECT prefs FROM users WHERE id = ?')
			.bind(me.id)
			.first<string>('prefs');
		expect(JSON.parse(prefs!).personalise).toBe(false);
		const required = await api('POST', '/me/consents/terms/withdraw', {
			cookie: me.cookie,
			body: {}
		});
		expect(required.status).toBe(409);
	});
});

describe('delete account (flow 12)', () => {
	it('needs a fresh sign-in and the handle, signs out everywhere, can be cancelled, then wipes', async () => {
		const me = await createUser(env);
		const other = await createUser(env);
		expect(
			(await api('POST', '/me/delete', { cookie: me.cookie, body: { handle: me.handle } })).status
		).toBe(403);
		await reauth(me);
		expect(
			(await api('POST', '/me/delete', { cookie: me.cookie, body: { handle: 'nope' } })).status
		).toBe(400);
		const res = await api('POST', '/me/delete', { cookie: me.cookie, body: { handle: me.handle } });
		expect(res.status).toBe(200);
		expect(await count(env, 'sessions', 'user_id = ?', me.id)).toBe(0);
		await settle(env);
		expect((await lastEmail('deletion_scheduled'))?.body).toContain(me.handle);

		// Signing in again during the grace period offers Cancel deletion.
		const back = await createUser(env);
		await env.DB.prepare('UPDATE sessions SET user_id = ? WHERE user_id = ?')
			.bind(me.id, back.id)
			.run();
		const cancel = await api('POST', '/me/delete/cancel', { cookie: back.cookie, body: {} });
		expect(cancel.status).toBe(200);
		expect(
			await env.DB.prepare('SELECT status FROM users WHERE id = ?')
				.bind(me.id)
				.first<string>('status')
		).toBe('active');

		// Delete again and let the grace period end: posts go, comments become "[deleted]".
		await reauth(me);
		const now = Date.now();
		const mine = ulid();
		const theirs = ulid();
		const comment = ulid();
		await env.DB.batch([
			env.DB.prepare(
				`INSERT INTO posts (id, author_id, type, title, body, body_masked, flair, slug, last_activity_at, created_at)
				 VALUES (?, ?, 'post', 'Mine', 'b', 'b', 'ask', 'm', ?, ?), (?, ?, 'post', 'Theirs', 'b', 'b', 'ask', 't', ?, ?)`
			).bind(mine, me.id, now, now, theirs, other.id, now, now),
			env.DB.prepare(
				`INSERT INTO comments (id, post_id, author_id, body, body_masked, created_at) VALUES (?, ?, ?, 'secret words', 'secret words', ?)`
			).bind(comment, theirs, me.id, now)
		]);
		await api('POST', '/me/delete', { cookie: back.cookie, body: { handle: me.handle } });
		await env.DB.prepare('UPDATE users SET deletion_requested_at = ? WHERE id = ?')
			.bind(now - DELETION_GRACE_MS - 1000, me.id)
			.run();
		expect((await wipeDueAccounts(env)).wiped).toBeGreaterThanOrEqual(1);
		expect(await count(env, 'users', 'id = ?', me.id)).toBe(0);
		expect(await count(env, 'posts', 'id = ?', mine)).toBe(0);
		expect(await count(env, 'posts', 'id = ?', theirs)).toBe(1);
		const c = await env.DB.prepare('SELECT status, body, author_id FROM comments WHERE id = ?')
			.bind(comment)
			.first();
		expect(c).toEqual({ status: 'deleted', body: '', author_id: null });
	});
});

describe('Terms updated (checkpoint 15)', () => {
	it('blocks posting until the member accepts the new version', async () => {
		const me = await createUser(env);
		await env.DB.prepare("UPDATE users SET terms_version = '0.9' WHERE id = ?").bind(me.id).run();
		const post = await api('POST', '/posts', {
			cookie: me.cookie,
			body: { type: 'post', title: 'Hello', body: 'Hello world', flair: 'ask' }
		});
		expect(post.status).toBe(403);
		expect((await post.data()).error.code).toBe('policy_update');
		expect((await api('POST', '/me/policy/accept', { cookie: me.cookie, body: {} })).status).toBe(
			200
		);
		const row = await env.DB.prepare(
			'SELECT terms_version, privacy_version FROM users WHERE id = ?'
		)
			.bind(me.id)
			.first();
		expect(row).toEqual({
			terms_version: POLICY.terms.current,
			privacy_version: POLICY.privacy_core.current
		});
		expect(await count(env, 'consents', "user_id = ? AND method = 'update_dialog'", me.id)).toBe(2);
	});
});

describe('grievances and copyright notices (checkpoints 13, 14)', () => {
	it('needs the accuracy box, sets the legal deadline, alerts admins and repeats every 15 minutes', async () => {
		const admin = await createUser(env, { role: 'admin' });
		const bad = await api('POST', '/grievances', {
			body: {
				kind: 'intimate_or_impersonation',
				name: 'A',
				email: 'a@example.com',
				description: 'Someone posted a fake of me',
				accurate: false
			}
		});
		expect((await bad.data()).error.code).toBe('accurate_required');
		const now = Date.now();
		const res = await api('POST', '/grievances', {
			body: {
				kind: 'intimate_or_impersonation',
				name: 'A',
				email: 'a@example.com',
				url: 'https://cleed.qxmcu.workers.dev/p/01ABCDEFGHJKMNPQRSTVWXYZ12',
				description: 'Someone posted a fake of me',
				accurate: true
			}
		});
		expect(res.status).toBe(201);
		const { id } = await res.data();
		const row = await env.DB.prepare(
			'SELECT deadline, received_at, complainant_email_enc FROM grievances WHERE id = ?'
		)
			.bind(id)
			.first<{ deadline: number; received_at: number; complainant_email_enc: string }>();
		expect(row!.deadline - row!.received_at).toBe(2 * 3_600_000);
		expect(row!.complainant_email_enc).not.toContain('@');
		await settle(env);
		expect(
			await count(env, 'notifications', "user_id = ? AND type = 'legal_alert'", admin.id)
		).toBe(1);

		expect((await escalateGrievances(env, now + 60_000)).escalated).toBe(0);
		expect((await escalateGrievances(env, now + 16 * 60_000)).escalated).toBeGreaterThanOrEqual(1);
		await env.DB.prepare('UPDATE grievances SET ack_at = ? WHERE id = ?').bind(now, id).run();
		const later = await escalateGrievances(env, now + 60 * 60_000);
		const stillOpen = await env.DB.prepare('SELECT escalations FROM grievances WHERE id = ?')
			.bind(id)
			.first<number>('escalations');
		expect(stillOpen).toBe(2);
		expect(later.escalated).toBeGreaterThanOrEqual(0);
	});

	it('copyright notices need all three boxes', async () => {
		const body = {
			name: 'Owner',
			email: 'o@example.com',
			address: '1 Road, Kochi',
			work: 'My photograph of the backwaters',
			url: 'https://cleed.qxmcu.workers.dev/p/01ABCDEFGHJKMNPQRSTVWXYZ12',
			proof: 'Original RAW file',
			notFairDealing: 'It is copied in full without credit',
			accurate: true,
			authorised: true,
			suit: false
		};
		expect((await (await api('POST', '/copyright-notices', { body })).data()).error.code).toBe(
			'suit_required'
		);
		const ok = await api('POST', '/copyright-notices', { body: { ...body, suit: true } });
		expect(ok.status).toBe(201);
		const { id } = await ok.data();
		const row = await env.DB.prepare(
			'SELECT type, deadline - received_at AS window FROM grievances WHERE id = ?'
		)
			.bind(id)
			.first();
		expect(row).toEqual({ type: 'copyright', window: 36 * 3_600_000 });
	});

	it('publishes three months of counts', async () => {
		const res = await (await api('GET', '/transparency')).data();
		expect(res.months).toHaveLength(3);
		expect(res.months[0].grievances.length).toBeGreaterThan(0);
	});
});

describe('rules reminder (every 3 months)', () => {
	it('emails members who have not visited for 90 days', async () => {
		const quiet = await createUser(env, { session: false });
		await env.DB.prepare('UPDATE users SET rules_reminded_at = 1 WHERE id = ?')
			.bind(quiet.id)
			.run();
		const res = await remindInactive(env);
		expect(res.reminded).toBeGreaterThanOrEqual(1);
		expect((await lastEmail('rules_reminder'))?.user_id).toBeTruthy();
	});
});
