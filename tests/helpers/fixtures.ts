// Direct D1 fixtures for API tests (users, identities, sessions), bypassing the sign-in flow.
import { encrypt } from '#lib/server/crypto.ts';
import { keyedHash, randomToken } from '#lib/server/keys.ts';
import { ulid } from '#lib/shared/ulid.ts';
import type { TestEnv } from './env.ts';

let n = 0;

export type Fixture = { id: string; handle: string; token: string; cookie: string };

export async function createUser(
	env: TestEnv,
	opts: {
		provider?: 'github' | 'google' | 'discord' | 'gitlab';
		providerUserId?: string;
		email?: string | null;
		status?: string;
		karma?: number;
		isBuilder?: boolean;
		role?: 'member' | 'admin';
		createdAt?: number;
		postCount?: number;
		prefs?: Record<string, unknown>;
		session?: boolean;
		ageBand?: '14-17' | '18+';
		humanCheck?: 'passed' | 'unverified' | null;
	} = {}
): Promise<Fixture> {
	n += 1;
	const now = Date.now();
	const id = ulid(now);
	const handle = `user_${n}_${Math.floor(Math.random() * 1e6)}`;
	const email = opts.email === undefined ? `${handle}@example.com` : opts.email;
	await env.DB.batch([
		env.DB.prepare(
			`INSERT INTO users (id, handle, display_name, status, karma, is_builder, role, created_at, post_count,
			                    prefs, age_band, human_check, birth_ym, onboarding_step, terms_version, privacy_version)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '1990-01', 6, '1.0', '1.0')`
		).bind(
			id,
			handle,
			`User ${n}`,
			opts.status ?? 'active',
			opts.karma ?? 0,
			opts.isBuilder ? 1 : 0,
			opts.role ?? 'member',
			opts.createdAt ?? now - 30 * 86_400_000,
			opts.postCount ?? 10,
			JSON.stringify(opts.prefs ?? {}),
			opts.ageBand ?? '18+',
			opts.humanCheck === undefined ? 'passed' : opts.humanCheck
		),
		env.DB.prepare(
			`INSERT INTO identities (id, user_id, provider, provider_user_id, email_enc, email_verified, email_hash, linked_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
		).bind(
			ulid(now),
			id,
			opts.provider ?? 'github',
			opts.providerUserId ?? `pid-${id}`,
			email ? await encrypt(email, env.DATA_KEY) : null,
			email ? 1 : 0,
			email ? await keyedHash(env.DATA_KEY, 'email', email) : null,
			now
		)
	]);
	let token = '';
	if (opts.session !== false) {
		token = randomToken(32);
		await env.DB.prepare(
			'INSERT INTO sessions (id, user_id, device, last_seen, expires_at) VALUES (?, ?, ?, ?, ?)'
		)
			.bind(await keyedHash(env.DATA_KEY, 'session', token), id, 'test', now, now + 86_400_000)
			.run();
	}
	return { id, handle, token, cookie: `__Host-cleed_session=${token}` };
}

/** Collects Set-Cookie headers into a Cookie header value (latest value wins, Max-Age=0 removes). */
export class Jar {
	private cookies = new Map<string, string>();
	constructor(initial: Record<string, string> = {}) {
		for (const [k, v] of Object.entries(initial)) this.cookies.set(k, v);
	}
	take(res: Response) {
		for (const c of res.headers.getSetCookie()) {
			const [pair, ...attrs] = c.split(';');
			const i = pair!.indexOf('=');
			const name = pair!.slice(0, i).trim();
			const value = decodeURIComponent(pair!.slice(i + 1).trim());
			if (attrs.some((a) => a.trim().toLowerCase() === 'max-age=0')) this.cookies.delete(name);
			else this.cookies.set(name, value);
		}
		return res;
	}
	get(name: string) {
		return this.cookies.get(name);
	}
	set(name: string, value: string) {
		this.cookies.set(name, value);
	}
	header() {
		return [...this.cookies].map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('; ');
	}
}

export async function count(env: TestEnv, table: string, where = '1=1', ...params: unknown[]) {
	const r = await env.DB.prepare(`SELECT count(*) AS c FROM ${table} WHERE ${where}`)
		.bind(...params)
		.first<{ c: number }>();
	return r?.c ?? 0;
}

/** Joins a community the way the join dialog does: ticks the rules (when it has any). */
export async function joinWithRules(
	env: TestEnv,
	call: (m: string, p: string, o?: { cookie?: string; body?: unknown }) => Promise<Response>,
	cookie: string,
	slug: string,
	userFlairId?: string
) {
	const res = await call('POST', `/communities/${slug}/join`, {
		cookie,
		body: { acceptRules: true, ...(userFlairId ? { userFlairId } : {}) }
	});
	if (res.status !== 200) throw new Error(`join ${slug} failed: ${res.status}`);
}

/** A community's first post flair, for posting there in tests. */
export async function postFlairOf(env: TestEnv, communityId: string) {
	const row = await env.DB.prepare(
		`SELECT id FROM community_flairs WHERE community_id = ? AND kind = 'post' ORDER BY position LIMIT 1`
	)
		.bind(communityId)
		.first<{ id: string }>();
	return row!.id;
}
