// Web Push with WebCrypto only: RFC 8291 message encryption (aes128gcm, RFC 8188) and a
// VAPID ES256 JWT (RFC 8292). All crypto runs natively, well inside the 10 ms CPU budget.
import { b64url } from '../keys.ts';
import { outboundFetch } from '../outbound.ts';

export type PushTarget = { endpoint: string; p256dh: string; auth: string };
export type PushResult =
	{ ok: true } | { ok: false; gone: boolean; retry: boolean; status: number; reason?: string };

/** Push services Cleed sends to. Subscriptions to any other host are refused. */
const PUSH_HOSTS = [
	/^fcm\.googleapis\.com$/,
	/^updates\.push\.services\.mozilla\.com$/,
	/^web\.push\.apple\.com$/,
	/\.notify\.windows\.com$/,
	/^push\.stub$/
];

export function pushEndpointAllowed(endpoint: string, allowStub = false): boolean {
	let u: URL;
	try {
		u = new URL(endpoint);
	} catch {
		return false;
	}
	if (u.protocol !== 'https:' || u.port || u.username || endpoint.length > 1000) return false;
	return PUSH_HOSTS.some((re) => re.test(u.hostname) && (allowStub || u.hostname !== 'push.stub'));
}

const enc = new TextEncoder();
const concat = (...parts: Uint8Array[]) => {
	const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
	let i = 0;
	for (const p of parts) {
		out.set(p, i);
		i += p.length;
	}
	return out;
};

async function hkdf(
	salt: Uint8Array,
	ikm: Uint8Array,
	info: Uint8Array,
	bytes: number
): Promise<Uint8Array> {
	const key = await crypto.subtle.importKey('raw', ikm as BufferSource, 'HKDF', false, [
		'deriveBits'
	]);
	return new Uint8Array(
		await crypto.subtle.deriveBits(
			{ name: 'HKDF', hash: 'SHA-256', salt: salt as BufferSource, info: info as BufferSource },
			key,
			bytes * 8
		)
	);
}

/** Encrypts one payload for one subscription (single record, RFC 8291 §4). */
export async function encryptPayload(
	target: Pick<PushTarget, 'p256dh' | 'auth'>,
	plaintext: Uint8Array,
	salt = crypto.getRandomValues(new Uint8Array(16))
) {
	const uaPublic = b64url.decode(target.p256dh);
	const authSecret = b64url.decode(target.auth);
	if (uaPublic.length !== 65 || uaPublic[0] !== 4 || authSecret.length !== 16)
		throw new Error('bad subscription keys');
	const local = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
		'deriveBits'
	])) as CryptoKeyPair;
	const asPublic = new Uint8Array(
		(await crypto.subtle.exportKey('raw', local.publicKey)) as ArrayBuffer
	);
	const uaKey = await crypto.subtle.importKey(
		'raw',
		uaPublic,
		{ name: 'ECDH', namedCurve: 'P-256' },
		false,
		[]
	);
	const ecdh = new Uint8Array(
		await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, local.privateKey, 256)
	);
	const ikm = await hkdf(
		authSecret,
		ecdh,
		concat(enc.encode('WebPush: info\0'), uaPublic, asPublic),
		32
	);
	const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
	const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
	const key = await crypto.subtle.importKey('raw', cek as BufferSource, 'AES-GCM', false, [
		'encrypt'
	]);
	const record = concat(plaintext, new Uint8Array([2])); // last-record delimiter, no padding
	const ct = new Uint8Array(
		await crypto.subtle.encrypt(
			{ name: 'AES-GCM', iv: nonce as BufferSource },
			key,
			record as BufferSource
		)
	);
	const header = new Uint8Array(16 + 4 + 1 + 65);
	header.set(salt, 0);
	new DataView(header.buffer).setUint32(16, 4096);
	header[20] = 65;
	header.set(asPublic, 21);
	return concat(header, ct);
}

type VapidJwk = JsonWebKey & { x: string; y: string; d: string };

function parseVapid(secret: string): VapidJwk {
	const jwk = JSON.parse(secret) as VapidJwk;
	if (jwk.kty !== 'EC' || jwk.crv !== 'P-256' || !jwk.x || !jwk.y || !jwk.d)
		throw new Error('VAPID_PRIVATE_KEY is not a P-256 JWK');
	return jwk;
}

/** The application server key the browser subscribes with (uncompressed point, base64url). */
export function vapidPublicKey(secret: string): string {
	const jwk = parseVapid(secret);
	return b64url.encode(concat(new Uint8Array([4]), b64url.decode(jwk.x), b64url.decode(jwk.y)));
}

/** The public key, or null when VAPID_PRIVATE_KEY is missing or isn't a valid P-256 JWK. */
export function vapidPublicKeyOrNull(secret: string | undefined): string | null {
	if (!secret) return null;
	try {
		return vapidPublicKey(secret);
	} catch {
		return null;
	}
}

export async function vapidAuthorization(
	secret: string,
	subject: string,
	endpoint: string,
	now = Date.now()
): Promise<string> {
	const jwk = parseVapid(secret);
	const key = await crypto.subtle.importKey(
		'jwk',
		{ kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y, d: jwk.d },
		{ name: 'ECDSA', namedCurve: 'P-256' },
		false,
		['sign']
	);
	const part = (o: unknown) => b64url.encode(enc.encode(JSON.stringify(o)));
	const unsigned = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject })}`;
	const sig = new Uint8Array(
		await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(unsigned))
	);
	return `vapid t=${unsigned}.${b64url.encode(sig)}, k=${vapidPublicKey(secret)}`;
}

export type PushMessage = { title: string; body: string; url: string; tag?: string };

/** Sends one message. 404/410 mean the subscription is gone; 429 and 5xx are retried later. */
export async function sendPush(
	env: Env,
	target: PushTarget,
	msg: PushMessage
): Promise<PushResult> {
	if (!vapidPublicKeyOrNull(env.VAPID_PRIVATE_KEY))
		return { ok: false, gone: false, retry: false, status: 0, reason: 'not_configured' };
	const body = await encryptPayload(target, enc.encode(JSON.stringify(msg)));
	let failure = 'network';
	const res = await outboundFetch(
		env,
		target.endpoint,
		{
			method: 'POST',
			headers: {
				authorization: await vapidAuthorization(
					env.VAPID_PRIVATE_KEY,
					env.VAPID_SUBJECT,
					target.endpoint
				),
				'content-encoding': 'aes128gcm',
				'content-type': 'application/octet-stream',
				ttl: '86400',
				urgency: 'normal'
			},
			body
		},
		5000
	).catch((e: unknown) => {
		failure = e instanceof Error && e.name === 'TimeoutError' ? 'timeout' : 'network';
		return null;
	});
	if (!res) {
		logPushFailure(target.endpoint, 0, failure);
		return { ok: false, gone: false, retry: true, status: 0, reason: failure };
	}
	if (res.ok) return { ok: true };
	// The push service's error text says why (for FCM, e.g. a VAPID key mismatch); it's logged
	// for `wrangler tail`, never shown to members.
	const detail = (await res.text().catch(() => '')).slice(0, 200);
	logPushFailure(target.endpoint, res.status, detail);
	return {
		ok: false,
		gone: res.status === 404 || res.status === 410,
		retry: res.status === 429 || res.status >= 500,
		status: res.status,
		reason: res.status === 403 || res.status === 401 ? 'credentials' : 'rejected'
	};
}

function logPushFailure(endpoint: string, status: number, detail: string) {
	let host = 'invalid';
	try {
		host = new URL(endpoint).hostname;
	} catch {
		/* invalid endpoint */
	}
	console.error(JSON.stringify({ level: 'error', event: 'push_failed', host, status, detail }));
}
