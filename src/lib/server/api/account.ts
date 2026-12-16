// Settings › Your data and Delete account (build-spec › Settings; Key user flows 11 and 12;
// Legal checkpoints 4, 5, 10, 11, 15 and 16). Export and delete need a fresh sign-in with a
// linked provider on this session (checkpoint 16), recorded as an `account_action` consent row.
import { Hono } from 'hono';
import { istDate } from '../../shared/format.ts';
import type { Context } from 'hono';
import type { ApiEnv } from './app.ts';
import { jsonBody } from './app.ts';
import { ApiError, errors } from '../errors.ts';
import { enforceRateLimit } from '../ratelimit.ts';
import { keyedHash, randomToken } from '../keys.ts';
import { consentStatement, CONSENT_VERSIONS } from '../consent.ts';
import { notify } from '../notify/notify.ts';
import { DELETION_GRACE_MS, emailMember, REAUTH_MS } from '../account.ts';
import { POLICY } from '../../shared/policy.ts';
import { ulid } from '../../shared/ulid.ts';
import type { SessionUser } from '../auth/session.ts';

export const EXPORT_TTL_MS = 7 * 86_400_000;
const PAGE = 25;

/** Optional consents a member can withdraw here; required ones mean deleting the account. */
const WITHDRAWABLE = [
	'personalisation',
	'mature_content',
	'connection_telegram',
	'connection_discord',
	'push',
	'career_import'
] as const;
type Withdrawable = (typeof WITHDRAWABLE)[number];
const REQUIRED = ['terms', 'privacy_core', 'age_declaration', 'parent_consent'] as const;

function signedIn(me: SessionUser | null): SessionUser {
	if (!me) throw errors.unauthorized();
	return me;
}

export function reauthFresh(me: SessionUser, now = Date.now()) {
	return !!me.reauthAt && now - me.reauthAt < REAUTH_MS;
}

function requireReauth(me: SessionUser) {
	if (!reauthFresh(me))
		throw new ApiError(403, 'reauth_required', 'Sign in again with a linked account to continue.');
}

type Section =
	| 'profile'
	| 'posts'
	| 'comments'
	| 'feedback_given'
	| 'feedback_received'
	| 'form_answers'
	| 'forms'
	| 'settings';
export const EXPORT_SECTIONS: Section[] = [
	'profile',
	'posts',
	'comments',
	'feedback_given',
	'feedback_received',
	'form_answers',
	'forms',
	'settings'
];

function cursorOf(raw: string | undefined) {
	if (!raw) return null;
	const [t, id] = raw.split('_');
	const at = Number(t);
	return Number.isFinite(at) && id && /^[0-9A-Z]{26}$/.test(id) ? { at, id } : null;
}
const nextCursor = <T extends { id: string; created_at: number }>(rows: T[]) =>
	rows.length > PAGE ? `${rows[PAGE - 1]!.created_at}_${rows[PAGE - 1]!.id}` : null;

async function exportSection(c: Context<ApiEnv>, me: SessionUser, section: Section) {
	const db = c.get('db');
	const cur = cursorOf(c.req.query('cursor'));
	const after = cur ? ' AND (created_at < ? OR (created_at = ? AND id < ?))' : '';
	const afterArgs = cur ? [cur.at, cur.at, cur.id] : [];
	switch (section) {
		case 'profile': {
			const [user, identities, career, interests, marks] = await Promise.all([
				db.first(
					`SELECT id, handle, display_name, one_liner, bio, city, links, open_to, birth_ym, age_band,
					        is_builder, builder_method, karma, craft_rank, accent, motif, terms_version,
					        privacy_version, created_at FROM users WHERE id = ?`,
					me.id
				),
				db.all(
					'SELECT provider, provider_handle, linked_at FROM identities WHERE user_id = ?',
					me.id
				),
				db.all(
					`SELECT kind, title, organisation, details, start_month, end_month, is_current, description,
					        visibility FROM career_entries INDEXED BY career_entries_user WHERE user_id = ? LIMIT 200`,
					me.id
				),
				db.all('SELECT topic FROM interests WHERE user_id = ?', me.id),
				db.all('SELECT mark, earned_at FROM marks WHERE user_id = ?', me.id)
			]);
			return { items: [{ user, identities, career, interests, marks }], next: null };
		}
		case 'settings': {
			const [user, words, consents] = await Promise.all([
				db.first<Record<string, unknown>>('SELECT theme, prefs FROM users WHERE id = ?', me.id),
				db.all('SELECT word FROM muted_words WHERE user_id = ? LIMIT 50', me.id),
				db.all(
					`SELECT type, version, action, method, created_at FROM consents INDEXED BY consents_user_type
					  WHERE user_id = ? ORDER BY type, created_at LIMIT 200`,
					me.id
				)
			]);
			return { items: [{ ...user, mutedWords: words, consents }], next: null };
		}
		case 'posts': {
			const rows = await db.all<{ id: string; created_at: number }>(
				`SELECT p.id, p.type, p.title, p.body, p.flair, p.link_url, p.is_mature, p.ai_assisted, p.status,
				        p.images, p.created_at, p.edited_at, b.name AS build_name, b.one_liner AS build_one_liner,
				        b.build_status, b.links AS build_links, b.stack AS build_stack
				   FROM posts p INDEXED BY posts_author_created LEFT JOIN builds b ON b.post_id = p.id
				  WHERE p.author_id = ?${after.replaceAll('created_at', 'p.created_at').replaceAll(' id <', ' p.id <')}
				  ORDER BY p.created_at DESC, p.id DESC LIMIT ?`,
				me.id,
				...afterArgs,
				PAGE + 1
			);
			return { items: rows.slice(0, PAGE), next: nextCursor(rows) };
		}
		case 'comments': {
			const rows = await db.all<{ id: string; created_at: number }>(
				`SELECT id, post_id, parent_id, body, status, created_at, edited_at
				   FROM comments INDEXED BY comments_author_created
				  WHERE author_id = ?${after} ORDER BY created_at DESC, id DESC LIMIT ?`,
				me.id,
				...afterArgs,
				PAGE + 1
			);
			return { items: rows.slice(0, PAGE), next: nextCursor(rows) };
		}
		case 'feedback_given': {
			const rows = await db.all<{ id: string; created_at: number }>(
				`SELECT id, build_id, idea, design, execution, usefulness, would_use, works, change, is_full,
				        helpful_at, author_reply, created_at FROM feedback INDEXED BY feedback_reviewer_created
				  WHERE reviewer_id = ?${after} ORDER BY created_at DESC, id DESC LIMIT ?`,
				me.id,
				...afterArgs,
				PAGE + 1
			);
			return { items: rows.slice(0, PAGE), next: nextCursor(rows) };
		}
		case 'feedback_received': {
			// One build per page with its feedback (at most 200 reviews each).
			const builds = await db.all<{ id: string; created_at: number; name: string }>(
				`SELECT p.id, p.created_at, b.name FROM posts p INDEXED BY posts_author_created
				   JOIN builds b ON b.post_id = p.id
				  WHERE p.author_id = ? AND p.type = 'build'${after.replaceAll('created_at', 'p.created_at').replaceAll(' id <', ' p.id <')}
				  ORDER BY p.created_at DESC, p.id DESC LIMIT 2`,
				me.id,
				...afterArgs
			);
			const build = builds[0];
			if (!build) return { items: [], next: null };
			const feedback = await db.all(
				`SELECT f.idea, f.design, f.execution, f.usefulness, f.would_use, f.works, f.change, f.is_full,
				        f.helpful_at, f.author_reply, f.created_at, u.handle AS reviewer
				   FROM feedback f INDEXED BY feedback_build_created LEFT JOIN users u ON u.id = f.reviewer_id
				  WHERE f.build_id = ? ORDER BY f.created_at LIMIT 200`,
				build.id
			);
			return {
				items: [{ build: build.id, name: build.name, feedback }],
				next: builds.length > 1 ? `${build.created_at}_${build.id}` : null
			};
		}
		case 'form_answers': {
			// Answers this member sent to other builders' feedback forms, with the questions asked.
			const rows = await db.all<{ id: string; created_at: number }>(
				`SELECT r.id, r.answers, r.created_at, f.title AS form, f.questions
				   FROM feedback_responses r INDEXED BY feedback_responses_user
				   JOIN feedback_forms f ON f.id = r.form_id
				  WHERE r.user_id = ?${after.replaceAll('created_at', 'r.created_at').replaceAll(' id <', ' r.id <')}
				  ORDER BY r.created_at DESC, r.id DESC LIMIT ?`,
				me.id,
				...afterArgs,
				PAGE + 1
			);
			return { items: rows.slice(0, PAGE), next: nextCursor(rows) };
		}
		case 'forms': {
			// One form per page with its answers (at most 500 each, never who sent them) and report.
			const forms = await db.all<{ id: string; created_at: number }>(
				`SELECT f.id, f.build_id, f.title, f.intro, f.questions, f.status, f.created_at,
				        r.body AS report, r.created_at AS report_at
				   FROM feedback_forms f INDEXED BY feedback_forms_owner
				   LEFT JOIN feedback_reports r ON r.form_id = f.id
				  WHERE f.owner_id = ?${after.replaceAll('created_at', 'f.created_at').replaceAll(' id <', ' f.id <')}
				  ORDER BY f.created_at DESC, f.id DESC LIMIT 2`,
				me.id,
				...afterArgs
			);
			const form = forms[0];
			if (!form) return { items: [], next: null };
			const answers = await db.all(
				`SELECT answers, created_at FROM feedback_responses INDEXED BY feedback_responses_form
				  WHERE form_id = ? ORDER BY id LIMIT 500`,
				form.id
			);
			return {
				items: [{ ...form, answers }],
				next: forms.length > 1 ? `${form.created_at}_${form.id}` : null
			};
		}
	}
}

export function accountRoutes() {
	const r = new Hono<ApiEnv>();

	/** Settings › Your data: consent records, accepted versions, exports and the re-sign-in state. */
	r.get('/me/data', async (c) => {
		const me = signedIn(c.get('me'));
		const db = c.get('db');
		const [rows, exports] = await Promise.all([
			db.all<{
				type: string;
				version: string;
				action: string;
				method: string | null;
				created_at: number;
			}>(
				`SELECT type, version, action, method, created_at FROM consents INDEXED BY consents_user_type
				  WHERE user_id = ? ORDER BY created_at DESC LIMIT 200`,
				me.id
			),
			db.all<{ id: string; created_at: number; expires_at: number; downloaded_at: number | null }>(
				`SELECT id, created_at, expires_at, downloaded_at FROM data_exports INDEXED BY data_exports_user
				  WHERE user_id = ? ORDER BY created_at DESC LIMIT 5`,
				me.id
			)
		]);
		const latest = new Map<string, (typeof rows)[number]>();
		for (const row of rows) if (!latest.has(row.type)) latest.set(row.type, row);
		const consents = [...latest.values()]
			.filter((x) => x.type !== 'account_action')
			.map((x) => ({
				type: x.type,
				version: x.version,
				active: x.action === 'given',
				at: x.created_at,
				method: x.method,
				required: (REQUIRED as readonly string[]).includes(x.type),
				withdrawable: x.action === 'given' && (WITHDRAWABLE as readonly string[]).includes(x.type)
			}));
		return c.json({
			consents,
			accepted: { terms: me.termsVersion, privacy: me.privacyVersion },
			current: { terms: POLICY.terms.current, privacy: POLICY.privacy_core.current },
			exports: exports.map((e) => ({
				id: e.id,
				createdAt: e.created_at,
				expiresAt: e.expires_at,
				downloadedAt: e.downloaded_at
			})),
			reauthUntil: reauthFresh(me) ? me.reauthAt! + REAUTH_MS : null
		});
	});

	r.post('/me/consents/:type/withdraw', async (c) => {
		const me = signedIn(c.get('me'));
		const type = c.req.param('type') as Withdrawable;
		if (!(WITHDRAWABLE as readonly string[]).includes(type)) {
			if ((REQUIRED as readonly string[]).includes(type))
				throw new ApiError(
					409,
					'required_consent',
					'This consent is needed to run your account. To withdraw it, delete your account.'
				);
			throw errors.notFound();
		}
		const env = c.env;
		const now = Date.now();
		const statements: D1PreparedStatement[] = [
			await consentStatement(env, c.req.raw, me.id, type, 'withdrawn', 'settings', now)
		];
		if (type === 'personalisation' || type === 'mature_content') {
			const key = type === 'personalisation' ? 'personalise' : 'showMature';
			statements.push(
				env.DB.prepare(
					`UPDATE users SET prefs = json_set(prefs, '$.${key}', json('false')), updated_at = ? WHERE id = ?`
				).bind(now, me.id)
			);
		}
		if (type === 'connection_telegram' || type === 'connection_discord')
			statements.push(
				env.DB.prepare('DELETE FROM connections WHERE user_id = ? AND kind = ?').bind(
					me.id,
					type === 'connection_telegram' ? 'telegram' : 'discord'
				)
			);
		if (type === 'push')
			statements.push(
				env.DB.prepare('DELETE FROM push_subscriptions WHERE user_id = ?').bind(me.id)
			);
		await env.DB.batch(statements);
		return c.json({ withdrawn: type });
	});

	/** Checkpoint 15: accept the updated Terms and Privacy Notice. */
	r.post('/me/policy/accept', async (c) => {
		const me = signedIn(c.get('me'));
		const now = Date.now();
		await c.env.DB.batch([
			await consentStatement(c.env, c.req.raw, me.id, 'terms', 'given', 'update_dialog', now),
			await consentStatement(
				c.env,
				c.req.raw,
				me.id,
				'privacy_core',
				'given',
				'update_dialog',
				now
			),
			c.env.DB.prepare(
				'UPDATE users SET terms_version = ?, privacy_version = ?, updated_at = ? WHERE id = ?'
			).bind(CONSENT_VERSIONS.terms, CONSENT_VERSIONS.privacy_core, now, me.id)
		]);
		return c.json({ terms: CONSENT_VERSIONS.terms, privacy: CONSENT_VERSIONS.privacy_core });
	});

	r.post('/me/rules-reminder/seen', async (c) => {
		const me = signedIn(c.get('me'));
		await c.get('db').run('UPDATE users SET rules_reminded_at = ? WHERE id = ?', Date.now(), me.id);
		return c.json({ ok: true });
	});

	/** Key user flow 11: a link valid 7 days, sent to the bell and by email. One a day. */
	r.post('/me/export', async (c) => {
		const me = signedIn(c.get('me'));
		if (me.status === 'awaiting_parent' || me.status === 'onboarding') throw errors.forbidden();
		requireReauth(me);
		await enforceRateLimit(c.env.RL_WRITE, `user:${me.id}`);
		const now = Date.now();
		const recent = await c.get('db').first<{ created_at: number }>(
			`SELECT created_at FROM data_exports INDEXED BY data_exports_user
				  WHERE user_id = ? AND created_at > ? ORDER BY created_at DESC LIMIT 1`,
			me.id,
			now - 86_400_000
		);
		if (recent)
			throw new ApiError(
				429,
				'export_limit',
				'You can request one export a day. Use the link from your last request.'
			);
		const token = randomToken(32);
		const id = ulid(now);
		await c.env.DB.batch([
			c.env.DB.prepare(
				'INSERT INTO data_exports (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)'
			).bind(id, me.id, await keyedHash(c.env.DATA_KEY, 'export', token), now + EXPORT_TTL_MS, now),
			await consentStatement(c.env, c.req.raw, me.id, 'account_action', 'given', 'export', now)
		]);
		const url = `/export/${token}`;
		c.executionCtx.waitUntil(
			Promise.all([
				notify(c.env, {
					userId: me.id,
					type: 'export_ready',
					target: 'export:' + id,
					text: 'Your data export is ready',
					url
				}),
				emailMember(
					c.env,
					me.id,
					'export_ready',
					'Your Cleed data export is ready',
					`Your export is ready. Open this link while signed in to download it (valid for 7 days):\n${c.env.PUBLIC_ORIGIN}${url}`
				)
			]).catch((e) =>
				console.error(JSON.stringify({ event: 'export_notify_failed', e: String(e) }))
			)
		);
		return c.json({ url, expiresAt: now + EXPORT_TTL_MS }, 201);
	});

	r.get('/me/export/:token/:section', async (c) => {
		const me = signedIn(c.get('me'));
		const section = c.req.param('section') as Section;
		if (!EXPORT_SECTIONS.includes(section)) throw errors.notFound();
		const row = await c
			.get('db')
			.first<{ id: string; user_id: string; expires_at: number }>(
				'SELECT id, user_id, expires_at FROM data_exports WHERE token_hash = ?',
				await keyedHash(c.env.DATA_KEY, 'export', c.req.param('token'))
			);
		if (!row || row.user_id !== me.id) throw errors.notFound();
		if (row.expires_at <= Date.now())
			throw new ApiError(410, 'export_expired', 'This export link has expired. Request a new one.');
		c.header('cache-control', 'private, no-store');
		const page = await exportSection(c, me, section);
		if (section === 'settings' && !page.next)
			await c
				.get('db')
				.run(
					'UPDATE data_exports SET downloaded_at = COALESCE(downloaded_at, ?) WHERE id = ?',
					Date.now(),
					row.id
				);
		return c.json(page);
	});

	/** Key user flow 12: type the handle, re-signed-in, 14-day grace, then the wipe job. */
	r.post('/me/delete', async (c) => {
		const me = signedIn(c.get('me'));
		if (me.status === 'deleting')
			throw new ApiError(409, 'already_deleting', 'Deletion is already scheduled.');
		requireReauth(me);
		const body = await jsonBody<{ handle?: unknown }>(c.req.raw);
		if (
			typeof body.handle !== 'string' ||
			body.handle.trim().replace(/^@/, '').toLowerCase() !== me.handle.toLowerCase()
		)
			throw errors.badRequest('Type your handle exactly to confirm.', 'handle_mismatch');
		const now = Date.now();
		await c.env.DB.batch([
			c.env.DB.prepare(
				"UPDATE users SET status_before_delete = status, status = 'deleting', deletion_requested_at = ?, updated_at = ? WHERE id = ? AND status != 'deleting'"
			).bind(now, now, me.id),
			await consentStatement(c.env, c.req.raw, me.id, 'account_action', 'given', 'delete', now),
			// Signed out everywhere.
			c.env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(me.id)
		]);
		const at = istDate(now + DELETION_GRACE_MS);
		c.executionCtx.waitUntil(
			emailMember(
				c.env,
				me.id,
				'deletion_scheduled',
				'Your Cleed account will be deleted',
				`Your account @${me.handle} is scheduled for deletion on ${at}. To cancel, sign in before then and choose Cancel deletion.`
			).catch(() => undefined)
		);
		return c.json({ deletesAt: now + DELETION_GRACE_MS });
	});

	r.post('/me/delete/cancel', async (c) => {
		const me = signedIn(c.get('me'));
		if (me.status !== 'deleting')
			throw new ApiError(409, 'not_deleting', 'No deletion is scheduled.');
		const now = Date.now();
		// Cancelling returns the account to where it was: a running mute or suspension, a teen
		// still waiting for a parent, or unfinished onboarding stay that way.
		const [restored] = await c.env.DB.batch([
			c.env.DB.prepare(
				`UPDATE users SET status = CASE
				   WHEN status_before_delete = 'cooloff' AND cooloff_until > ?1 THEN 'cooloff'
				   WHEN status_before_delete IN ('awaiting_parent', 'onboarding') THEN status_before_delete
				   ELSE 'active' END,
				 status_before_delete = NULL, deletion_requested_at = NULL, updated_at = ?1
				 WHERE id = ?2 AND status = 'deleting' RETURNING status`
			).bind(now, me.id),
			await consentStatement(c.env, c.req.raw, me.id, 'account_action', 'withdrawn', 'delete', now)
		]);
		const status = (restored?.results[0] as { status?: string } | undefined)?.status ?? 'active';
		return c.json({ status });
	});

	r.get('/me/delete', async (c) => {
		const me = signedIn(c.get('me'));
		const row = await c
			.get('db')
			.first<{ deletion_requested_at: number | null }>(
				'SELECT deletion_requested_at FROM users WHERE id = ?',
				me.id
			);
		return c.json({
			status: me.status,
			deletesAt:
				me.status === 'deleting' && row?.deletion_requested_at
					? row.deletion_requested_at + DELETION_GRACE_MS
					: null,
			reauthUntil: reauthFresh(me) ? me.reauthAt! + REAUTH_MS : null
		});
	});

	return r;
}
