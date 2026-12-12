// The four OAuth providers (build-spec › Sign in; blueprint › Sign-in and membership).
// Each returns one normalised identity; email is kept only when the provider says it is verified.
import { outboundFetch } from '../outbound.ts';

export const PROVIDERS = ['github', 'google', 'discord', 'gitlab'] as const;
export type Provider = (typeof PROVIDERS)[number];
export const PROVIDER_NAMES: Record<Provider, string> = {
	github: 'GitHub',
	google: 'Google',
	discord: 'Discord',
	gitlab: 'GitLab'
};

export function isProvider(p: string | undefined): p is Provider {
	return !!p && (PROVIDERS as readonly string[]).includes(p);
}

export type ProviderIdentity = {
	provider: Provider;
	providerUserId: string;
	handle: string | null;
	name: string | null;
	email: string | null;
	emailVerified: boolean;
};

type ProviderEnv = Env;

type Config = {
	authorize: string;
	token: string;
	scope: string;
	clientId: (env: ProviderEnv) => string;
	clientSecret: (env: ProviderEnv) => string;
	extraAuthorize?: Record<string, string>;
};

export const CONFIG: Record<Provider, Config> = {
	github: {
		authorize: 'https://github.com/login/oauth/authorize',
		token: 'https://github.com/login/oauth/access_token',
		scope: 'read:user user:email',
		clientId: (e) => e.GITHUB_CLIENT_ID,
		clientSecret: (e) => e.GITHUB_CLIENT_SECRET,
		extraAuthorize: { allow_signup: 'true' }
	},
	google: {
		authorize: 'https://accounts.google.com/o/oauth2/v2/auth',
		token: 'https://oauth2.googleapis.com/token',
		scope: 'openid email profile',
		clientId: (e) => e.GOOGLE_CLIENT_ID,
		clientSecret: (e) => e.GOOGLE_CLIENT_SECRET,
		extraAuthorize: { prompt: 'select_account' }
	},
	discord: {
		authorize: 'https://discord.com/oauth2/authorize',
		token: 'https://discord.com/api/oauth2/token',
		scope: 'identify email',
		clientId: (e) => e.DISCORD_CLIENT_ID,
		clientSecret: (e) => e.DISCORD_CLIENT_SECRET
	},
	gitlab: {
		authorize: 'https://gitlab.com/oauth/authorize',
		token: 'https://gitlab.com/oauth/token',
		scope: 'read_user',
		clientId: (e) => e.GITLAB_CLIENT_ID,
		clientSecret: (e) => e.GITLAB_CLIENT_SECRET
	}
};

export function callbackUrl(origin: string, provider: Provider): string {
	return `${origin}/auth/${provider}/callback`;
}

export function authorizeUrl(
	env: ProviderEnv,
	provider: Provider,
	opts: { origin: string; state: string; challenge: string }
): string {
	const c = CONFIG[provider];
	const params = new URLSearchParams({
		response_type: 'code',
		client_id: c.clientId(env),
		redirect_uri: callbackUrl(opts.origin, provider),
		scope: c.scope,
		state: opts.state,
		code_challenge: opts.challenge,
		code_challenge_method: 'S256',
		...c.extraAuthorize
	});
	return `${c.authorize}?${params}`;
}

export class ProviderError extends Error {}

export async function exchangeCode(
	env: ProviderEnv,
	provider: Provider,
	opts: { origin: string; code: string; verifier: string }
): Promise<string> {
	const c = CONFIG[provider];
	const res = await outboundFetch(env, c.token, {
		method: 'POST',
		headers: { accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded' },
		body: new URLSearchParams({
			grant_type: 'authorization_code',
			code: opts.code,
			redirect_uri: callbackUrl(opts.origin, provider),
			client_id: c.clientId(env),
			client_secret: c.clientSecret(env),
			code_verifier: opts.verifier
		})
	});
	if (!res.ok) throw new ProviderError(`token exchange failed: ${res.status}`);
	const body = (await res.json()) as { access_token?: unknown; error?: unknown };
	if (typeof body.access_token !== 'string' || !body.access_token)
		throw new ProviderError('no access token');
	return body.access_token;
}

async function getJson<T>(env: ProviderEnv, url: string, token: string): Promise<T> {
	const res = await outboundFetch(env, url, {
		headers: { authorization: `Bearer ${token}`, accept: 'application/json' }
	});
	if (!res.ok) throw new ProviderError(`${url} failed: ${res.status}`);
	return (await res.json()) as T;
}

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
const id = (v: unknown): string => {
	if (typeof v === 'string' && v) return v;
	if (typeof v === 'number' && Number.isFinite(v)) return String(v);
	throw new ProviderError('missing user id');
};

export async function fetchIdentity(
	env: ProviderEnv,
	provider: Provider,
	token: string
): Promise<ProviderIdentity> {
	switch (provider) {
		case 'github': {
			const u = await getJson<Record<string, unknown>>(env, 'https://api.github.com/user', token);
			const emails = await getJson<{ email: string; primary: boolean; verified: boolean }[]>(
				env,
				'https://api.github.com/user/emails',
				token
			).catch(() => []);
			const primary = Array.isArray(emails)
				? emails.find((e) => e.primary && e.verified && typeof e.email === 'string')
				: undefined;
			return {
				provider,
				providerUserId: id(u.id),
				handle: str(u.login),
				name: str(u.name),
				email: primary?.email ?? null,
				emailVerified: !!primary
			};
		}
		case 'google': {
			const u = await getJson<Record<string, unknown>>(
				env,
				'https://openidconnect.googleapis.com/v1/userinfo',
				token
			);
			const email = str(u.email);
			return {
				provider,
				providerUserId: id(u.sub),
				handle: email ? email.split('@')[0]! : null,
				name: str(u.name),
				email,
				emailVerified: u.email_verified === true
			};
		}
		case 'discord': {
			const u = await getJson<Record<string, unknown>>(
				env,
				'https://discord.com/api/users/@me',
				token
			);
			return {
				provider,
				providerUserId: id(u.id),
				handle: str(u.username),
				name: str(u.global_name) ?? str(u.username),
				email: str(u.email),
				emailVerified: u.verified === true
			};
		}
		case 'gitlab': {
			const u = await getJson<Record<string, unknown>>(
				env,
				'https://gitlab.com/api/v4/user',
				token
			);
			const confirmed = str(u.confirmed_at) !== null;
			return {
				provider,
				providerUserId: id(u.id),
				handle: str(u.username),
				name: str(u.name),
				email: confirmed ? str(u.email) : null,
				emailVerified: confirmed && str(u.email) !== null
			};
		}
	}
}

/** Google and Discord must vouch for the email; the spec refuses sign-in otherwise. */
export function requiresVerifiedEmail(provider: Provider): boolean {
	return provider === 'google' || provider === 'discord';
}

/** Never keep an unverified email, whatever the provider. */
export function verifiedEmail(identity: ProviderIdentity): string | null {
	return identity.emailVerified && identity.email ? identity.email.toLowerCase() : null;
}
