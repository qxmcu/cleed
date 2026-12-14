// Onboarding (build-spec › Onboarding, Key user flow 1). Step 1 turns the pending-identity cookie
// into a user, identity, consents and session in one batch; steps 2–5 save as they go so a
// member resumes at the same step.
import { ApiError, errors } from './errors.ts';
import { clearCookie } from './http.ts';
import { keyedHash } from './keys.ts';
import { encrypt } from './crypto.ts';
import { ulid } from '../shared/ulid.ts';
import { handleProblem } from '../shared/handle.ts';
import { ageBand, ageFromBirthYm, parseBirthYm } from '../shared/age.ts';
import { PENDING_COOKIE, readPending, type PendingIdentity } from './auth/oauth.ts';
import { prepareSession, type SessionUser } from './auth/session.ts';
import { verifiedEmail, type Provider } from './auth/providers.ts';
import { consentStatement, CONSENT_VERSIONS } from './consent.ts';
import { importable, listRepos, passesBuilderCheck, type Repo } from './builder.ts';
import type { Db } from './db.ts';
import { openRequest, parseParentEmail, teenSignupOpen } from './consent/teen.ts';

import { IMPORT_COOKIE, importGrantCookie, readImportGrant } from './repo-grant.ts';
export { IMPORT_COOKIE };

export const LAST_STEP = 5;
export const MAX_IMPORTS = 10;

const fail = (status: number, code: string, message: string) => new ApiError(status, code, message);

export type Step1Input = {
	birthYm: unknown;
	handle: unknown;
	displayName: unknown;
	terms: unknown;
	privacy: unknown;
	realDob: unknown;
	parentEmail?: unknown;
};

export async function handleAvailable(db: Db, handle: string, now = Date.now()): Promise<boolean> {
	const [user, freed] = await Promise.all([
		db.first('SELECT 1 FROM users WHERE handle = ?', handle),
		db.first(
			'SELECT 1 FROM handle_history WHERE old_handle = ? AND released_at > ?',
			handle,
			now - 30 * 86_400_000
		)
	]);
	return !user && !freed;
}

export type Step1Result =
	| { ok: true; userId: string; cookies: string[]; next: string }
	| { ok: false; code: 'under_14' | 'teen_closed'; message: string; cookies: string[] };

/**
 * Validates step 1. Under 14 clears the pending cookie and writes nothing. 14–17 does the same
 * while TEEN_SIGNUP_ENABLED is off (production until an email provider is connected); with it on,
 * the account is created read-only as `awaiting_parent` and the parent is emailed. 18+ creates
 * everything in one batch.
 */
export async function submitStep1(
	env: Env,
	db: Db,
	request: Request,
	raw: Step1Input,
	now = Date.now()
): Promise<Step1Result> {
	const pending = await readPending(env, request);
	if (!pending)
		throw fail(401, 'pending_expired', 'Your sign-in timed out. Sign in again to continue.');

	const ym = parseBirthYm(raw.birthYm);
	if (!ym) throw errors.badRequest('Pick your birth month and year.', 'birth_ym');
	if (raw.realDob !== true)
		throw errors.badRequest('Confirm this is your real date of birth.', 'age_declaration_required');
	const band = ageBand(ageFromBirthYm(ym, now));
	const clearPending = [clearCookie(PENDING_COOKIE)];
	if (band === 'under14')
		return { ok: false, code: 'under_14', message: 'Cleed is for ages 14+', cookies: clearPending };
	const teen = band === '14-17';
	if (teen && !teenSignupOpen(env)) {
		return {
			ok: false,
			code: 'teen_closed',
			message:
				'Cleed accounts for under-18s open soon. You can read everything without an account.',
			cookies: clearPending
		};
	}

	const parentEmail = teen ? parseParentEmail(raw.parentEmail, verifiedEmail(pending)) : null;

	const handle = typeof raw.handle === 'string' ? raw.handle.trim() : '';
	const problem = handleProblem(handle);
	if (problem === 'format')
		throw errors.badRequest('Handles are 3–20 letters, numbers or underscores.', 'handle_format');
	if (problem === 'reserved') throw fail(409, 'handle_taken', 'That handle is taken.');
	const displayName =
		typeof raw.displayName === 'string' ? raw.displayName.trim().replace(/\s+/g, ' ') : '';
	if (!displayName) throw errors.badRequest('Add a display name.', 'display_name_required');
	if ([...displayName].length > 50)
		throw errors.badRequest('Display names are up to 50 characters.', 'display_name_too_long');
	if (raw.terms !== true)
		throw errors.badRequest('Agree to the Terms of Service to continue.', 'terms_required');
	if (raw.privacy !== true)
		throw errors.badRequest('Consent to the data use described to continue.', 'privacy_required');

	if (!(await handleAvailable(db, handle, now)))
		throw fail(409, 'handle_taken', 'That handle is taken.');
	const taken = await db.first(
		'SELECT 1 FROM identities WHERE provider = ? AND provider_user_id = ?',
		pending.provider,
		pending.providerUserId
	);
	if (taken)
		throw fail(
			409,
			'identity_taken',
			'That account is already a separate Cleed account. Sign in instead.'
		);

	// Builder check at sign-up (Key user flow 4). A provider error never blocks sign-up.
	let repos: Repo[] = [];
	if (!teen && pending.token && (pending.provider === 'github' || pending.provider === 'gitlab')) {
		repos = await listRepos(env, pending.provider, pending.token, pending.providerUserId).catch(
			(err) => {
				console.error(
					JSON.stringify({ level: 'warn', where: 'builder_check', message: String(err) })
				);
				return [];
			}
		);
	}
	// Teens can't post builds, so the Builder check doesn't apply to them.
	const builder = !teen && passesBuilderCheck(repos, now);

	const userId = ulid(now);
	const email = verifiedEmail(pending);
	const session = await prepareSession(env, userId, request, now);
	const birthYm = `${ym.year}-${String(ym.month).padStart(2, '0')}`;
	const statements: D1PreparedStatement[] = [
		env.DB.prepare(
			`INSERT INTO users (id, handle, display_name, birth_ym, age_band, status, is_builder, builder_method,
			                    terms_version, privacy_version, onboarding_step, prefs, rules_reminded_at, created_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 2, ?, ?, ?)`
		).bind(
			userId,
			handle,
			displayName,
			birthYm,
			teen ? '14-17' : '18+',
			teen ? 'awaiting_parent' : 'onboarding',
			builder ? 1 : 0,
			builder ? pending.provider : null,
			CONSENT_VERSIONS.terms,
			CONSENT_VERSIONS.privacy_core,
			JSON.stringify({ swearMask: true }),
			now,
			now
		),
		env.DB.prepare(
			`INSERT INTO identities (id, user_id, provider, provider_user_id, provider_handle, email_enc,
			                         email_verified, email_hash, linked_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
		).bind(
			ulid(now),
			userId,
			pending.provider,
			pending.providerUserId,
			pending.handle,
			email ? await encrypt(email, env.DATA_KEY) : null,
			email ? 1 : 0,
			email ? await keyedHash(env.DATA_KEY, 'email', email) : null,
			now
		),
		await consentStatement(env, request, userId, 'terms', 'given', 'checkbox', now),
		await consentStatement(env, request, userId, 'privacy_core', 'given', 'checkbox', now),
		await consentStatement(env, request, userId, 'age_declaration', 'given', 'checkbox', now),
		session.statement,
		env.DB.prepare('INSERT OR IGNORE INTO known_devices (user_id, device_hash) VALUES (?, ?)').bind(
			userId,
			session.deviceHash
		)
	];
	const parent = parentEmail
		? await openRequest(env, { id: userId, handle }, parentEmail, now)
		: null;
	if (parent) statements.push(parent.statement);
	try {
		await env.DB.batch(statements);
	} catch (e) {
		if (/UNIQUE/i.test(String(e))) throw fail(409, 'handle_taken', 'That handle is taken.');
		throw e;
	}
	// The account and session exist now; a failed parent email must not turn that into a 500.
	// The waiting screen offers Resend and Change email.
	if (parent)
		await parent
			.send()
			.catch((err) =>
				console.error(
					JSON.stringify({ level: 'error', where: 'parent_email', message: String(err) })
				)
			);

	const cookies = [...clearPending, ...session.cookies];
	if (!teen && pending.token && importable(repos).length) {
		cookies.push(
			await importGrantCookie(env, {
				p: pending.provider,
				t: pending.token,
				u: pending.providerUserId,
				uid: userId
			})
		);
	}
	return { ok: true, userId, cookies, next: teen ? '/consent/waiting' : '/onboarding/2' };
}

/** Public, non-fork repos for step 3, or null when there is no import grant for this member. */
export async function importableRepos(
	env: Env,
	request: Request,
	me: SessionUser
): Promise<{ provider: Provider; repos: Repo[] } | null> {
	const grant = await readImportGrant(env, request, me.id);
	if (!grant) return null;
	const repos = await listRepos(env, grant.p, grant.t, grant.u).catch((err) => {
		console.error(JSON.stringify({ level: 'warn', where: 'repo_import', message: String(err) }));
		return null;
	});
	if (!repos) return null;
	return { provider: grant.p, repos: importable(repos).slice(0, 50) };
}

/** Pending identity details used to prefill step 1. */
export async function pendingPrefill(
	env: Env,
	request: Request
): Promise<Pick<PendingIdentity, 'provider' | 'handle' | 'name' | 'emailMatch'> | null> {
	const p = await readPending(env, request);
	return p
		? { provider: p.provider, handle: p.handle, name: p.name, emailMatch: p.emailMatch ?? null }
		: null;
}

/** Moves the member's saved step forward (never back). */
export function advance(env: Env, userId: string, to: number) {
	return env.DB.prepare(
		'UPDATE users SET onboarding_step = MAX(onboarding_step, ?), updated_at = ? WHERE id = ?'
	).bind(Math.min(to, LAST_STEP + 1), Date.now(), userId);
}

export type Suggestion = {
	id: string;
	handle: string;
	displayName: string;
	avatarKey: string | null;
	oneLiner: string | null;
	shared: number;
};
export type CommunitySuggestion = {
	id: string;
	slug: string;
	name: string;
	oneLiner: string | null;
	memberCount: number;
};

/** Step 4: 9 suggested Builders by shared interests (then same city, then karma), plus 3 official communities. */
export async function suggestions(db: Db, me: { id: string }) {
	const people = await db.all<{
		id: string;
		handle: string;
		display_name: string;
		avatar_key: string | null;
		one_liner: string | null;
		shared: number;
	}>(
		`WITH mine AS (SELECT topic FROM interests WHERE user_id = ?1),
		      cand AS (SELECT i.user_id, COUNT(*) AS shared FROM interests i INDEXED BY interests_topic_user
		               WHERE i.topic IN (SELECT topic FROM mine) AND i.user_id <> ?1
		               GROUP BY i.user_id LIMIT 300)
		 SELECT u.id, u.handle, u.display_name, u.avatar_key, u.one_liner, cand.shared
		 FROM cand JOIN users u ON u.id = cand.user_id
		 WHERE u.status = 'active' AND u.is_builder = 1
		 ORDER BY cand.shared DESC,
		          (u.city IS NOT NULL AND u.city = (SELECT city FROM users WHERE id = ?1)) DESC,
		          u.karma DESC
		 LIMIT 9`,
		me.id
	);
	const communities = await db.all<{
		id: string;
		slug: string;
		name: string;
		one_liner: string | null;
		member_count: number;
	}>(
		`SELECT id, slug, name, one_liner, member_count FROM communities
		 WHERE is_official = 1 AND archived = 0 ORDER BY member_count DESC LIMIT 3`
	);
	return {
		people: people.map<Suggestion>((p) => ({
			id: p.id,
			handle: p.handle,
			displayName: p.display_name,
			avatarKey: p.avatar_key,
			oneLiner: p.one_liner,
			shared: p.shared
		})),
		communities: communities.map<CommunitySuggestion>((c) => ({
			id: c.id,
			slug: c.slug,
			name: c.name,
			oneLiner: c.one_liner,
			memberCount: c.member_count
		}))
	};
}
