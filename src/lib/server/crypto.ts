// AES-256-GCM for *_enc columns, with WebCrypto only (cheap on the 10 ms CPU budget).
// DATA_KEY is a Worker secret: 32 random bytes, base64. Ciphertext format: v1.<iv>.<ct> (base64url).
const b64url = {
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

const keyCache = new Map<string, Promise<CryptoKey>>();

function importKey(base64Key: string): Promise<CryptoKey> {
	let key = keyCache.get(base64Key);
	if (!key) {
		const raw = b64url.decode(base64Key.replace(/=+$/, ''));
		if (raw.length !== 32) throw new Error('DATA_KEY must be 32 bytes');
		key = crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
		keyCache.set(base64Key, key);
	}
	return key;
}

export async function encrypt(plaintext: string, base64Key: string): Promise<string> {
	const iv = crypto.getRandomValues(new Uint8Array(12));
	const ct = await crypto.subtle.encrypt(
		{ name: 'AES-GCM', iv },
		await importKey(base64Key),
		new TextEncoder().encode(plaintext)
	);
	return `v1.${b64url.encode(iv)}.${b64url.encode(new Uint8Array(ct))}`;
}

export async function decrypt(ciphertext: string, base64Key: string): Promise<string> {
	const [v, iv, ct] = ciphertext.split('.');
	if (v !== 'v1' || !iv || !ct) throw new Error('Unknown ciphertext format');
	const pt = await crypto.subtle.decrypt(
		{ name: 'AES-GCM', iv: b64url.decode(iv) },
		await importKey(base64Key),
		b64url.decode(ct)
	);
	return new TextDecoder().decode(pt);
}

/** Encrypts bytes (used for compressed chat archives). Same key and scheme as encrypt(). */
export async function encryptBytes(plain: Uint8Array, base64Key: string): Promise<string> {
	const iv = crypto.getRandomValues(new Uint8Array(12));
	const ct = await crypto.subtle.encrypt(
		{ name: 'AES-GCM', iv },
		await importKey(base64Key),
		plain as BufferSource
	);
	return `v1.${b64url.encode(iv)}.${b64url.encode(new Uint8Array(ct))}`;
}

export async function decryptBytes(ciphertext: string, base64Key: string): Promise<Uint8Array> {
	const [v, iv, ct] = ciphertext.split('.');
	if (v !== 'v1' || !iv || !ct) throw new Error('Unknown ciphertext format');
	return new Uint8Array(
		await crypto.subtle.decrypt(
			{ name: 'AES-GCM', iv: b64url.decode(iv) },
			await importKey(base64Key),
			b64url.decode(ct)
		)
	);
}
