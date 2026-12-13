// Consent records (build-spec › Legal › consent checkpoints): append-only rows with the version
// shown, the method, and keyed hashes of the IP and user agent.
import { keyedHash } from './keys.ts';
import { clientIp } from './http.ts';
import { ulid } from '../shared/ulid.ts';
import { POLICY } from '../shared/policy.ts';

/** Versions of the texts each consent refers to. Bump when the wording or policy changes. */
export const CONSENT_VERSIONS = {
	terms: POLICY.terms.current,
	privacy_core: POLICY.privacy_core.current,
	parent_consent: '1.0',
	moderator_agreement: '1.0',
	account_action: '1.0',
	age_declaration: '1.0',
	personalisation: '1.0',
	mature_content: '1.0',
	content_ack: '1.0',
	connection_telegram: '1.0',
	connection_discord: '1.0',
	push: '1.0',
	career_import: '1.0',
	builder_fetch: '1.0',
	dm_terms: '1.0',
	trusted_parent: '1.0'
} as const;
export type ConsentType = keyof typeof CONSENT_VERSIONS;

export async function consentStatement(
	env: Env,
	request: Request,
	userId: string,
	type: ConsentType,
	action: 'given' | 'withdrawn',
	method = 'checkbox',
	now = Date.now()
): Promise<D1PreparedStatement> {
	const [ipHash, uaHash] = await Promise.all([
		keyedHash(env.DATA_KEY, 'ip', clientIp(request)),
		keyedHash(env.DATA_KEY, 'ip', request.headers.get('user-agent') ?? '')
	]);
	return env.DB.prepare(
		`INSERT INTO consents (id, user_id, type, version, action, method, ip_hash, ua_hash, created_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
	).bind(ulid(now), userId, type, CONSENT_VERSIONS[type], action, method, ipHash, uaHash, now);
}

export async function recordConsent(
	env: Env,
	request: Request,
	userId: string,
	type: ConsentType,
	action: 'given' | 'withdrawn',
	method = 'checkbox'
): Promise<void> {
	await (await consentStatement(env, request, userId, type, action, method)).run();
}

/** Latest action for one consent type, or null if never recorded. */
export async function latestConsent(env: Env, userId: string, type: ConsentType) {
	return env.DB.prepare(
		'SELECT action, version FROM consents WHERE user_id = ? AND type = ? ORDER BY created_at DESC LIMIT 1'
	)
		.bind(userId, type)
		.first<{ action: 'given' | 'withdrawn'; version: string }>();
}
