// Web Push encryption (RFC 8291) and VAPID (RFC 8292), checked by decrypting with node:crypto.
import {
	createDecipheriv,
	createECDH,
	createPublicKey,
	generateKeyPairSync,
	hkdfSync,
	verify
} from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { b64url } from '#lib/server/keys.ts';
import {
	encryptPayload,
	pushEndpointAllowed,
	vapidAuthorization,
	vapidPublicKey
} from '#lib/server/notify/webpush.ts';

function subscriber() {
	const ecdh = createECDH('prime256v1');
	ecdh.generateKeys();
	const auth = crypto.getRandomValues(new Uint8Array(16));
	return {
		ecdh,
		p256dh: b64url.encode(new Uint8Array(ecdh.getPublicKey())),
		auth: b64url.encode(auth),
		authBytes: auth
	};
}

function decrypt(body: Uint8Array, sub: ReturnType<typeof subscriber>) {
	const salt = body.subarray(0, 16);
	const rs = new DataView(body.buffer, body.byteOffset).getUint32(16);
	const idlen = body[20]!;
	const asPublic = body.subarray(21, 21 + idlen);
	const ct = body.subarray(21 + idlen);
	const shared = sub.ecdh.computeSecret(asPublic);
	const uaPublic = sub.ecdh.getPublicKey();
	const info = Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic]);
	const ikm = Buffer.from(hkdfSync('sha256', shared, sub.authBytes, info, 32));
	const cek = Buffer.from(
		hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16)
	);
	const nonce = Buffer.from(
		hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12)
	);
	const d = createDecipheriv('aes-128-gcm', cek, nonce);
	d.setAuthTag(ct.subarray(ct.length - 16));
	const plain = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
	return { rs, idlen, plain };
}

function vapidKey() {
	const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
	return JSON.stringify(privateKey.export({ format: 'jwk' }));
}

describe('aes128gcm payload encryption', () => {
	it('round-trips through an independent decryptor', async () => {
		const sub = subscriber();
		const msg = JSON.stringify({ title: 'Cleed', body: 'Asha replied to your post', url: '/p/x' });
		const body = await encryptPayload(sub, new TextEncoder().encode(msg));
		const out = decrypt(body, sub);
		expect(out.rs).toBe(4096);
		expect(out.idlen).toBe(65);
		expect(out.plain.at(-1)).toBe(2);
		expect(out.plain.subarray(0, -1).toString()).toBe(msg);
	});

	it('rejects malformed subscription keys', async () => {
		await expect(
			encryptPayload({ p256dh: 'AAAA', auth: 'AAAA' }, new Uint8Array([1]))
		).rejects.toThrow();
	});
});

describe('VAPID', () => {
	it('signs an ES256 JWT for the push service origin that verifies with the public key', async () => {
		const secret = vapidKey();
		const header = await vapidAuthorization(
			secret,
			'https://cleed.qxmcu.workers.dev',
			'https://fcm.googleapis.com/fcm/send/abc',
			Date.UTC(2026, 11, 12)
		);
		const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(header)!;
		expect(m).toBeTruthy();
		const claims = JSON.parse(Buffer.from(m[2]!, 'base64url').toString());
		expect(claims).toMatchObject({
			aud: 'https://fcm.googleapis.com',
			sub: 'https://cleed.qxmcu.workers.dev'
		});
		expect(claims.exp - Date.UTC(2026, 11, 12) / 1000).toBe(12 * 3600);
		expect(m[4]).toBe(vapidPublicKey(secret));
		const jwk = JSON.parse(secret);
		const pub = createPublicKey({
			key: { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y },
			format: 'jwk'
		});
		const ok = verify(
			'sha256',
			Buffer.from(`${m[1]}.${m[2]}`),
			{ key: pub, dsaEncoding: 'ieee-p1363' },
			Buffer.from(m[3]!, 'base64url')
		);
		expect(ok).toBe(true);
		expect(b64url.decode(m[4]!).length).toBe(65);
	});
});

describe('push endpoints', () => {
	it('allows only known push services over https', () => {
		expect(pushEndpointAllowed('https://fcm.googleapis.com/fcm/send/x')).toBe(true);
		expect(pushEndpointAllowed('https://updates.push.services.mozilla.com/wpush/v2/x')).toBe(true);
		expect(pushEndpointAllowed('https://web.push.apple.com/x')).toBe(true);
		expect(pushEndpointAllowed('https://db5p.notify.windows.com/w/?token=x')).toBe(true);
		expect(pushEndpointAllowed('http://fcm.googleapis.com/x')).toBe(false);
		expect(pushEndpointAllowed('https://evil.example/x')).toBe(false);
		expect(pushEndpointAllowed('https://fcm.googleapis.com.evil.example/x')).toBe(false);
		expect(pushEndpointAllowed('https://fcm.googleapis.com:8443/x')).toBe(false);
		expect(pushEndpointAllowed('https://push.stub/x')).toBe(false);
		expect(pushEndpointAllowed('https://push.stub/x', true)).toBe(true);
	});
});
