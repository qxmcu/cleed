// Keys derived from DATA_KEY with HKDF, one per purpose, so a single Worker secret covers
// cookie sealing, session hashing, email matching and consent IP hashing. WebCrypto only.
export const b64url = {
	encode(bytes: Uint8Array): string {
		let s = '';
		for (const b of bytes) s += String.fromCharCode(b);
		return btoa(s).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
	},
	decode(s: string): Uint8Array<ArrayBuffer> {
		const bin = atob(s.replaceAll('-', '+').replaceAll('_', '/'));
		const out = new Uint8Array(bin.length);
		for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
		return out;
	}
};

const enc = new TextEncoder();
const dec = new TextDecoder();

export type KeyPurpose =
	| 'cookie'
	| 'session'
	| 'appeal-session'
	| 'email'
	| 'ip'
	| 'device'
	| 'code'
	| 'ban'
	| 'consent'
	| 'export'
	| 'trusted'
	| 'dm-ticket'
	| 'invite'
	| 'media';

const baseCache = new Map<string, Promise<CryptoKey>>();
const derivedCache = new Map<string, Promise<CryptoKey>>();

function baseKey(dataKey: string): Promise<CryptoKey> {
	let k = baseCache.get(dataKey);
	if (!k) {
		const raw = b64url.decode(dataKey.replace(/=+$/, ''));
		if (raw.length !== 32) throw new Error('DATA_KEY must be 32 bytes');
		k = crypto.subtle.importKey('raw', raw, 'HKDF', false, ['deriveKey']);
		baseCache.set(dataKey, k);
	}
	return k;
}

function derive(dataKey: string, purpose: KeyPurpose, kind: 'aes' | 'hmac'): Promise<CryptoKey> {
	const id = `${dataKey}|${purpose}|${kind}`;
	let k = derivedCache.get(id);
	if (!k) {
		k = baseKey(dataKey).then((base) =>
			crypto.subtle.deriveKey(
				{
					name: 'HKDF',
					hash: 'SHA-256',
					salt: enc.encode('cleed-v1'),
					info: enc.encode(`cleed:${purpose}:${kind}`)
				},
				base,
				kind === 'aes' ? { name: 'AES-GCM', length: 256 } : { name: 'HMAC', hash: 'SHA-256' },
				false,
				kind === 'aes' ? ['encrypt', 'decrypt'] : ['sign', 'verify']
			)
		);
		derivedCache.set(id, k);
	}
	return k;
}

/** Keyed hash for lookups (session ids, email matching, IP hashes). Hex. */
export async function keyedHash(dataKey: string, purpose: KeyPurpose, value: string) {
	const sig = await crypto.subtle.sign(
		'HMAC',
		await derive(dataKey, purpose, 'hmac'),
		enc.encode(value)
	);
	return toHex(new Uint8Array(sig));
}

export function toHex(bytes: Uint8Array): string {
	let s = '';
	for (const b of bytes) s += b.toString(16).padStart(2, '0');
	return s;
}

export async function sha256Hex(value: string | Uint8Array<ArrayBuffer>): Promise<string> {
	const data = typeof value === 'string' ? enc.encode(value) : value;
	return toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', data)));
}

export function randomToken(bytes = 32): string {
	return b64url.encode(crypto.getRandomValues(new Uint8Array(bytes)));
}

/**
 * Seals a JSON value for a cookie: AES-GCM with the cookie key, the cookie name as
 * associated data (a sealed value can't be replayed under another cookie name) and an expiry.
 */
export async function seal(dataKey: string, name: string, value: unknown, ttlMs: number) {
	const iv = crypto.getRandomValues(new Uint8Array(12));
	const payload = enc.encode(JSON.stringify({ v: value, exp: Date.now() + ttlMs }));
	const ct = await crypto.subtle.encrypt(
		{ name: 'AES-GCM', iv, additionalData: enc.encode(name) },
		await derive(dataKey, 'cookie', 'aes'),
		payload
	);
	return `${b64url.encode(iv)}.${b64url.encode(new Uint8Array(ct))}`;
}

/** Returns the sealed value, or null if missing, tampered with, for another cookie, or expired. */
export async function unseal<T>(dataKey: string, name: string, sealed: string | undefined | null) {
	if (!sealed) return null;
	const [iv, ct] = sealed.split('.');
	if (!iv || !ct) return null;
	try {
		const pt = await crypto.subtle.decrypt(
			{ name: 'AES-GCM', iv: b64url.decode(iv), additionalData: enc.encode(name) },
			await derive(dataKey, 'cookie', 'aes'),
			b64url.decode(ct)
		);
		const { v, exp } = JSON.parse(dec.decode(pt)) as { v: T; exp: number };
		if (typeof exp !== 'number' || exp < Date.now()) return null;
		return v;
	} catch {
		return null;
	}
}

/** PKCE S256 challenge for a verifier. */
export async function pkceChallenge(verifier: string): Promise<string> {
	return b64url.encode(new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(verifier))));
}

export function timingSafeEqual(a: string, b: string): boolean {
	const x = enc.encode(a);
	const y = enc.encode(b);
	let diff = x.length ^ y.length;
	for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
	return diff === 0;
}

/** HMAC-SHA256 (hex) with a raw shared secret, e.g. JOBS_HMAC_KEY. */
export async function hmacHex(secret: string, message: string): Promise<string> {
	const key = await crypto.subtle.importKey(
		'raw',
		enc.encode(secret),
		{ name: 'HMAC', hash: 'SHA-256' },
		false,
		['sign']
	);
	return toHex(new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(message))));
}
