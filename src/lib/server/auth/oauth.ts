// OAuth sign-in and account linking (build-spec › Sign in, Onboarding, Key user flows 1 and 3).
// Nothing is written to D1 for a new person until onboarding step 1 passes: the callback keeps
// the verified identity in a sealed, 30-minute HttpOnly cookie.
import { promoteAdults } from '../account.ts';
import { encrypt } from '../crypto.ts';
import { Db } from '../db.ts';
import {
	clearCookie,
	clientIp,
	deviceLabel,
	parseCookies,
	redirect,
	safeNext,
	setCookie
} from '../http.ts';
import { keyedHash, pkceChallenge, randomToken, seal, timingSafeEqual, unseal } from '../keys.ts';
import { outboundUrl } from '../outbound.ts';
import { enforceRateLimit } from '../ratelimit.ts';
import { sendNewDeviceEmail, sendProviderEmail } from '../security-email.ts';
import { notify } from '../notify/notify.ts';
import { ulid } from '../../shared/ulid.ts';
import { listRepos, passesBuilderCheck } from '../builder.ts';
import { importGrantCookie } from '../repo-grant.ts';
import {
	authorizeUrl,
	exchangeCode,
	fetchIdentity,
	PROVIDER_NAMES,
	requiresVerifiedEmail,
	verifiedEmail,
	type Provider,
	type ProviderIdentity
} from './providers.ts';
import { loadSession, prepareSession, SESSION_COOKIE, sessionTokenFrom } from './session.ts';
import { APPEAL_COOKIE, startAppealSession } from './appeal-session.ts';
import { expireTrackA } from '../moderation/cases.ts';
import { adminNext, adminReauthUrl, alertAdminSession } from './admin-fresh.ts';
import { control } from '../moderation/review.ts';

export const OAUTH_COOKIE = '__Host-cleed_oauth';
export const PENDING_COOKIE = '__Host-cleed_pending';
const OAUTH_TTL_MS = 10 * 60_000;
export const PENDING_TTL_MS = 30 * 60_000;

type OAuthState = {
	p: Provider;
	s: string; // state
	v: string; // PKCE verifier
	n: string; // next
	m: 'signin' | 'link' | 'repos' | 'appeal' | 'reauth';
	u?: string; // user id when linking or checking repos
	a?: 1; // re-confirming for admin access (/reauth/admin)
};

/** The verified identity waiting for onboarding step 1, plus the token for the repo import. */
export type PendingIdentity = ProviderIdentity & {
	token: string | null;
	next: string;
	/** Provider of an existing account with the same verified email (shown as a note, never merged). */
	emailMatch?: Provider | null;
};

type Waiter = (p: Promise<unknown>) => void;

const signinError = (code: string, extra: Record<string, string> = {}) =>
	`/signin?${new URLSearchParams({ error: code, ...extra })}`;
const linkResult = (params: Record<string, string>) =>
	`/settings/sign-in?${new URLSearchParams(params)}`;
const REPOS_RETURN = {
	verify: '/verify-builder',
	sync: '/settings/connections',
	onboarding: '/onboarding/3'
} as const;
// ?reauth=data|delete: checkpoint 16, a fresh sign-in with a linked provider before export or delete.
const REAUTH_RETURN = { data: '/settings/data', delete: '/settings/delete' } as const;

export async function startOAuth(
	env: Env,
	request: Request,
	provider: Provider
): Promise<Response> {
	const url = new URL(request.url);
	const ip = clientIp(request);
	try {
		// Per network and provider, so a classroom signing up together isn't blocked at once.
		await enforceRateLimit(env.RL_AUTH, `ip:${ip}:${provider}`);
	} catch {
		// A signed-in member linking or re-confirming goes back to where they started, with the
		// message, instead of /signin (which sends signed-in members home with no message).
		const back =
			url.searchParams.get('link') === '1'
				? linkResult({ error: 'rate_limited' })
				: url.searchParams.get('reauth') === 'data' || url.searchParams.get('reauth') === 'delete'
					? `${REAUTH_RETURN[url.searchParams.get('reauth') as 'data' | 'delete']}?error=rate_limited`
					: url.searchParams.get('reauth') === 'admin'
						? `${adminReauthUrl(url.searchParams.get('next') ?? '/admin')}&error=rate_limited`
						: signinError('rate_limited');
		return redirect(back);
	}
	const next = safeNext(url.searchParams.get('next'));
	const appeal = url.searchParams.get('appeal');
	if (appeal !== null && appeal !== 'latest' && !/^[0-9A-Z]{26}$/.test(appeal))
		return redirect(signinError('state'));
	const linking = url.searchParams.get('link') === '1';
	// ?repos=verify (/verify-builder), ?repos=sync (Settings › Connections) or ?repos=onboarding
	// (step 3): a signed-in member re-checks their GitHub/GitLab repos and gets a fresh
	// 30-minute import grant.
	const repos = url.searchParams.get('repos');
	const reposBack =
		(provider === 'github' || provider === 'gitlab') &&
		(repos === 'verify' || repos === 'sync' || repos === 'onboarding')
			? REPOS_RETURN[repos]
			: null;
	const reauth = url.searchParams.get('reauth');
	// ?reauth=admin&next=/admin/...: a fresh sign-in for admin tools (needed every 24 hours).
	const adminReauth = reauth === 'admin';
	const reauthBack =
		reauth === 'data' || reauth === 'delete'
			? REAUTH_RETURN[reauth]
			: adminReauth
				? adminNext(url.searchParams.get('next'))
				: null;
	let userId: string | undefined;

	if (linking || reposBack || reauthBack) {
		const back = reposBack ?? reauthBack ?? '/settings/sign-in';
		const user = await loadSession(env, new Db(env.DB), sessionTokenFrom(request));
		if (!user) return redirect(`/signin?next=${encodeURIComponent(back)}`);
		userId = user.id;
	}

	const state: OAuthState = {
		p: provider,
		s: randomToken(24),
		v: randomToken(48),
		n: appeal ?? reposBack ?? reauthBack ?? (linking ? '/settings/sign-in' : next),
		m: appeal
			? 'appeal'
			: reposBack
				? 'repos'
				: reauthBack
					? 'reauth'
					: linking
						? 'link'
						: 'signin',
		u: userId,
		...(adminReauth ? { a: 1 as const } : {})
	};
	const cookie = await seal(env.DATA_KEY, OAUTH_COOKIE, state, OAUTH_TTL_MS);
	const location = authorizeUrl(env, provider, {
		origin: url.origin,
		state: state.s,
		challenge: await pkceChallenge(state.v)
	});
	return redirect(outboundUrl(env, location), [
		setCookie(OAUTH_COOKIE, cookie, OAUTH_TTL_MS / 1000)
	]);
}

export async function oauthCallback(
	env: Env,
	request: Request,
	provider: Provider,
	waitUntil: Waiter
): Promise<Response> {
	const url = new URL(request.url);
	const cookies = parseCookies(request.headers.get('cookie'));
	const state = await unseal<OAuthState>(env.DATA_KEY, OAUTH_COOKIE, cookies[OAUTH_COOKIE]);
	const clear = [clearCookie(OAUTH_COOKIE)];
	const returnedState = url.searchParams.get('state') ?? '';

	// The state cookie is single use: it is cleared on every outcome.
	if (
		!state ||
		state.p !== provider ||
		!returnedState ||
		!timingSafeEqual(state.s, returnedState)
	) {
		return redirect(signinError('state'), clear);
	}
	const fail = (code: string, extra: Record<string, string> = {}) =>
		redirect(
			state.m === 'link'
				? linkResult({ error: code, ...extra })
				: state.m === 'reauth' && state.a
					? `${adminReauthUrl(state.n)}&${new URLSearchParams({ error: code, ...extra })}`
					: state.m === 'repos' || state.m === 'reauth'
						? `${state.n}?${new URLSearchParams({ error: code, ...extra })}`
						: signinError(code, extra),
			clear
		);

	if (url.searchParams.get('error')) return fail('cancelled', { provider });
	const code = url.searchParams.get('code');
	if (!code || code.length > 2048) return fail('provider', { provider });

	let token: string;
	let identity: ProviderIdentity;
	try {
		token = await exchangeCode(env, provider, { origin: url.origin, code, verifier: state.v });
		identity = await fetchIdentity(env, provider, token);
	} catch {
		return fail('provider', { provider });
	}

	if (requiresVerifiedEmail(provider) && !verifiedEmail(identity)) {
		return fail('unverified', { provider });
	}

	const existing = await env.DB.prepare(
		`SELECT i.user_id, u.status, u.onboarding_step FROM identities i JOIN users u ON u.id = i.user_id
		  WHERE i.provider = ? AND i.provider_user_id = ?`
	)
		.bind(provider, identity.providerUserId)
		.first<{ user_id: string; status: string; onboarding_step: number }>();

	if (state.m === 'appeal') {
		if (!existing) return fail('banned');
		const appealSession = await startAppealSession(
			env,
			existing.user_id,
			state.n === 'latest' ? null : state.n,
			[...clear, clearCookie(PENDING_COOKIE)]
		);
		if (appealSession) return appealSession;
		if (existing.status === 'banned') return fail('banned');
		// Not a ban (a warning, mute or suspension): a normal sign-in that lands on the decision (6·M9).
		state.m = 'signin';
		state.n = state.n === 'latest' ? '/appeal' : '/appeal/' + state.n;
	}
	if (existing?.status === 'banned' && state.m === 'signin') {
		await expireTrackA(env, Date.now(), existing.user_id);
		const current = await env.DB.prepare('SELECT status FROM users WHERE id = ?')
			.bind(existing.user_id)
			.first<string>('status');
		if (current === 'banned') {
			return (
				(await startAppealSession(env, existing.user_id, null, [
					...clear,
					clearCookie(PENDING_COOKIE)
				])) ?? fail('banned')
			);
		}
		if (current) existing.status = current;
	}
	const banHash = await keyedHash(env.DATA_KEY, 'ban', `${provider}:${identity.providerUserId}`);
	const banned = await env.DB.prepare('SELECT 1 FROM ban_fingerprints WHERE hmac = ?')
		.bind(banHash)
		.first();
	if (banned || existing?.status === 'banned') return fail('banned');

	if (state.m === 'reauth') {
		// Only an identity already linked to the signed-in account counts, on this same session.
		const current = await loadSession(env, new Db(env.DB), sessionTokenFrom(request));
		const back = (params: Record<string, string>) =>
			redirect(
				state.a
					? `${adminReauthUrl(state.n)}&${new URLSearchParams(params)}`
					: `${state.n}?${new URLSearchParams(params)}`,
				clear
			);
		if (!current || current.id !== state.u || existing?.user_id !== current.id)
			return back({ reauth: 'mismatch' });
		const now = Date.now();
		await env.DB.prepare('UPDATE sessions SET reauth_at = ? WHERE id = ?')
			.bind(now, current.sessionId)
			.run();
		if (state.a) {
			// A new 24 hours of admin access counts as an admin session start.
			if (current.role === 'admin')
				waitUntil(
					alertAdminSession(
						env,
						current,
						deviceLabel(request.headers.get('user-agent')),
						're-confirm',
						now
					).catch(() => undefined)
				);
			return redirect(adminNext(state.n), clear);
		}
		return back({ reauth: 'ok' });
	}
	if (state.m === 'link') {
		return linkIdentity(env, request, state, identity, existing?.user_id ?? null, clear, waitUntil);
	}
	if (state.m === 'repos') {
		return checkRepos(
			env,
			request,
			state,
			identity,
			token,
			existing?.user_id ?? null,
			clear,
			waitUntil
		);
	}

	if (existing) {
		if (existing.status === 'banned') return fail('banned');
		return signInExisting(env, request, existing.user_id, existing, state.n, clear, waitUntil);
	}

	const db = new Db(env.DB);
	if (await control(db, 'signup_paused', false)) return fail('signup_paused');
	if (await control(db, 'viral_mode', false)) {
		// A queue position is anonymous. No identity is persisted before onboarding.
		const now = new Date().toISOString().slice(0, 10);
		const position = await db.first<{ value: number }>(
			`INSERT INTO counters (key, value) VALUES (?, 1)
			 ON CONFLICT (key) DO UPDATE SET value = value + 1 RETURNING value`,
			'signup_queue:' + now
		);
		return fail('viral_mode', { position: String(position?.value ?? 1) });
	}

	// New identity. Never merge by email: if the verified email already belongs to an account,
	// sign-up still goes ahead as a separate account, and step 1 says how to link instead.
	const email = verifiedEmail(identity);
	let emailMatch: Provider | null = null;
	if (email) {
		const emailHash = await keyedHash(env.DATA_KEY, 'email', email);
		const match = await env.DB.prepare(
			'SELECT provider FROM identities WHERE email_hash = ? LIMIT 1'
		)
			.bind(emailHash)
			.first<{ provider: Provider }>();
		emailMatch = match?.provider ?? null;
	}

	const pending: PendingIdentity = {
		...identity,
		email,
		emailVerified: !!email,
		token: provider === 'github' || provider === 'gitlab' ? token : null,
		next: state.n,
		emailMatch
	};
	const sealed = await seal(env.DATA_KEY, PENDING_COOKIE, pending, PENDING_TTL_MS);
	return redirect('/onboarding/1', [
		...clear,
		setCookie(PENDING_COOKIE, sealed, PENDING_TTL_MS / 1000)
	]);
}

async function signInExisting(
	env: Env,
	request: Request,
	userId: string,
	user: { status: string; onboarding_step: number },
	next: string,
	clear: string[],
	waitUntil: Waiter
): Promise<Response> {
	const now = Date.now();
	// A member who turned 18 since their last sign-in moves to the 18+ band now.
	await promoteAdults(env, userId, now);
	const session = await prepareSession(env, userId, request, now);
	const known = await env.DB.prepare(
		'SELECT 1 FROM known_devices WHERE user_id = ? AND device_hash = ?'
	)
		.bind(userId, session.deviceHash)
		.first();
	const device = request.headers.get('user-agent');
	const statements = [session.statement];
	if (!known) {
		statements.push(
			env.DB.prepare(
				'INSERT OR IGNORE INTO known_devices (user_id, device_hash, label) VALUES (?, ?, ?)'
			).bind(userId, session.deviceHash, null)
		);
	}
	await env.DB.batch(statements);
	// An admin account signing in starts an admin session: the founder hears about it.
	const role = await env.DB.prepare('SELECT handle, role FROM users WHERE id = ?')
		.bind(userId)
		.first<{ handle: string; role: string }>();
	if (role?.role === 'admin')
		waitUntil(
			alertAdminSession(
				env,
				{ id: userId, handle: role.handle },
				deviceLabel(device),
				'sign-in',
				now
			).catch(() => undefined)
		);
	if (!known) {
		const cf = (request as Request & { cf?: { city?: string } }).cf;
		waitUntil(
			sendNewDeviceEmail(env, userId, {
				device: deviceLabel(device),
				city: cf?.city ?? null,
				at: now
			})
		);
	}
	const location =
		user.status === 'onboarding' ? `/onboarding/${Math.min(user.onboarding_step, 5)}` : next;
	return redirect(location, [
		...clear,
		clearCookie(PENDING_COOKIE),
		clearCookie(APPEAL_COOKIE),
		...session.cookies
	]);
}

async function linkIdentity(
	env: Env,
	request: Request,
	state: OAuthState,
	identity: ProviderIdentity,
	ownerId: string | null,
	clear: string[],
	waitUntil: Waiter
): Promise<Response> {
	const current = await loadSession(env, new Db(env.DB), sessionTokenFrom(request));
	if (!current || current.id !== state.u) {
		return redirect(signinError('state'), clear);
	}
	if (ownerId && ownerId !== current.id) {
		return redirect(linkResult({ error: 'taken', provider: identity.provider }), clear);
	}
	if (ownerId === current.id) {
		// Already linked: nothing changed, so no security email either.
		return redirect(linkResult({ already: identity.provider }), clear);
	}
	await addIdentity(env, current.id, identity, waitUntil);
	return redirect(linkResult({ linked: identity.provider }), clear);
}

/** Links a verified identity to an account, with a bell notice and a security email. */
async function addIdentity(
	env: Env,
	userId: string,
	identity: ProviderIdentity,
	waitUntil: Waiter
): Promise<void> {
	const current = { id: userId };
	const email = verifiedEmail(identity);
	const now = Date.now();
	await env.DB.prepare(
		`INSERT INTO identities (id, user_id, provider, provider_user_id, provider_handle, email_enc,
		                         email_verified, email_hash, linked_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
	)
		.bind(
			ulid(now),
			current.id,
			identity.provider,
			identity.providerUserId,
			identity.handle,
			email ? await encrypt(email, env.DATA_KEY) : null,
			email ? 1 : 0,
			email ? await keyedHash(env.DATA_KEY, 'email', email) : null,
			now
		)
		.run();
	waitUntil(
		Promise.all([
			notify(env, {
				userId: current.id,
				type: 'provider_linked',
				target: 'settings:sign-in',
				text: `${PROVIDER_NAMES[identity.provider]} was linked to your account`,
				url: '/settings/sign-in'
			}),
			sendProviderEmail(env, current.id, identity.provider, 'linked')
		])
	);
}

/**
 * Repo re-check for /verify-builder and Settings › Connections: the identity must be this
 * member's own (linked here if it belongs to no account yet). Passing the check makes them a
 * Builder; either way the token goes into a 30-minute import grant for the repo picker.
 */
async function checkRepos(
	env: Env,
	request: Request,
	state: OAuthState,
	identity: ProviderIdentity,
	token: string,
	ownerId: string | null,
	clear: string[],
	waitUntil: Waiter
): Promise<Response> {
	const current = await loadSession(env, new Db(env.DB), sessionTokenFrom(request));
	if (!current || current.id !== state.u) return redirect(signinError('state'), clear);
	const back = (params: Record<string, string>, cookies: string[] = []) =>
		redirect(`${state.n}?${new URLSearchParams(params)}`, [...clear, ...cookies]);
	if (ownerId && ownerId !== current.id)
		return back({ error: 'taken', provider: identity.provider });
	if (!ownerId) await addIdentity(env, current.id, identity, waitUntil);
	const repos = await listRepos(env, identity.provider, token, identity.providerUserId).catch(
		() => null
	);
	if (!repos) return back({ error: 'provider', provider: identity.provider });
	const passed = passesBuilderCheck(repos);
	if (passed && !current.isBuilder) {
		await env.DB.prepare(
			'UPDATE users SET is_builder = 1, builder_method = ?, updated_at = ? WHERE id = ? AND is_builder = 0'
		)
			.bind(identity.provider, Date.now(), current.id)
			.run();
	}
	const grant = await importGrantCookie(env, {
		p: identity.provider,
		t: token,
		u: identity.providerUserId,
		uid: current.id
	});
	return back({ checked: identity.provider, builder: passed || current.isBuilder ? '1' : '0' }, [
		grant
	]);
}

/** Reads and checks the pending-identity cookie (onboarding step 1). */
export async function readPending(env: Env, request: Request): Promise<PendingIdentity | null> {
	const cookies = parseCookies(request.headers.get('cookie'));
	return unseal<PendingIdentity>(env.DATA_KEY, PENDING_COOKIE, cookies[PENDING_COOKIE]);
}

export { SESSION_COOKIE };
