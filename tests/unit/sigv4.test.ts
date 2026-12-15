// AWS Signature Version 4 (src/lib/server/media/sigv4.ts) against the worked example in the
// Amazon S3 API reference ("GET Object", examplebucket, 24 May 2013).
import { describe, expect, it } from 'vitest';
import { signRequest, uriEncode } from '#lib/server/media/sigv4.ts';

const creds = {
	accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
	secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
	region: 'us-east-1'
};

describe('signRequest', () => {
	it('matches the published GET Object example', async () => {
		const headers = await signRequest(creds, {
			method: 'GET',
			url: new URL('https://examplebucket.s3.amazonaws.com/test.txt'),
			headers: { Range: 'bytes=0-9' },
			now: new Date('2013-05-24T00:00:00Z')
		});
		expect(headers['authorization']).toBe(
			'AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request, ' +
				'SignedHeaders=host;range;x-amz-content-sha256;x-amz-date, ' +
				'Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41'
		);
		expect(headers['x-amz-date']).toBe('20130524T000000Z');
		expect(headers['x-amz-content-sha256']).toBe(
			'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
		);
		// fetch sets Host itself; it is signed but not returned.
		expect(headers['host']).toBeUndefined();
	});

	it('signs the body hash it is given', async () => {
		const a = await signRequest(creds, {
			method: 'PUT',
			url: new URL('https://s3.example.com/bucket/a.png'),
			payloadHash: 'a'.repeat(64),
			now: new Date('2026-12-15T00:00:00Z')
		});
		const b = await signRequest(creds, {
			method: 'PUT',
			url: new URL('https://s3.example.com/bucket/a.png'),
			payloadHash: 'b'.repeat(64),
			now: new Date('2026-12-15T00:00:00Z')
		});
		expect(a['authorization']).not.toBe(b['authorization']);
	});

	it('encodes like RFC 3986', () => {
		expect(uriEncode('a b/c~d*')).toBe('a%20b%2Fc~d%2A');
		expect(uriEncode('/x y/z', true)).toBe('/x%20y/z');
	});
});
