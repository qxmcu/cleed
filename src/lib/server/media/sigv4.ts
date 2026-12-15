// AWS Signature Version 4 for the S3-compatible API (Backblaze B2 today), with WebCrypto only.
// Small on purpose: single-object GET, HEAD, PUT and DELETE with path-style URLs. The signing
// work is four HMACs and one SHA-256 of the body (at most 200 KB), well inside the CPU budget.
const enc = new TextEncoder();

const hex = (buf: ArrayBuffer) =>
	[...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

export async function sha256Hex(data: Uint8Array | string): Promise<string> {
	const bytes = typeof data === 'string' ? enc.encode(data) : data;
	return hex(await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>));
}

async function hmac(key: Uint8Array | ArrayBuffer, data: string): Promise<ArrayBuffer> {
	const k = await crypto.subtle.importKey(
		'raw',
		key as Uint8Array<ArrayBuffer>,
		{ name: 'HMAC', hash: 'SHA-256' },
		false,
		['sign']
	);
	return crypto.subtle.sign('HMAC', k, enc.encode(data));
}

/** RFC 3986 encoding, as SigV4 wants it (keeps A-Z a-z 0-9 - _ . ~). */
export function uriEncode(s: string, keepSlash = false): string {
	return [...enc.encode(s)]
		.map((b) => {
			const c = String.fromCharCode(b);
			if (/[A-Za-z0-9\-_.~]/.test(c) || (keepSlash && c === '/')) return c;
			return '%' + b.toString(16).toUpperCase().padStart(2, '0');
		})
		.join('');
}

export type SigV4Credentials = {
	accessKeyId: string;
	secretAccessKey: string;
	region: string;
	service?: string;
};

export type SignInput = {
	method: string;
	url: URL;
	headers?: Record<string, string>;
	/** Hex SHA-256 of the body; defaults to the empty body. */
	payloadHash?: string;
	/** For tests: the signing time. */
	now?: Date;
};

/** amz date (YYYYMMDDTHHMMSSZ) for a time. */
export const amzDate = (d: Date) => d.toISOString().replace(/[:-]|\.\d{3}/g, '');

/**
 * Signs a request and returns the headers to send (the given ones plus host, x-amz-date,
 * x-amz-content-sha256 and authorization).
 */
export async function signRequest(
	creds: SigV4Credentials,
	input: SignInput
): Promise<Record<string, string>> {
	const service = creds.service ?? 's3';
	const date = amzDate(input.now ?? new Date());
	const day = date.slice(0, 8);
	const payloadHash = input.payloadHash ?? (await sha256Hex(''));
	const headers: Record<string, string> = {};
	for (const [k, v] of Object.entries(input.headers ?? {})) headers[k.toLowerCase()] = v.trim();
	headers['host'] = input.url.host;
	headers['x-amz-date'] = date;
	headers['x-amz-content-sha256'] = payloadHash;

	const names = Object.keys(headers).sort();
	const canonicalHeaders = names.map((n) => `${n}:${headers[n]}\n`).join('');
	const signedHeaders = names.join(';');
	const query = [...input.url.searchParams.entries()]
		.map(([k, v]) => [uriEncode(k), uriEncode(v)] as const)
		.sort(([a, av], [b, bv]) => (a === b ? (av < bv ? -1 : 1) : a < b ? -1 : 1))
		.map(([k, v]) => `${k}=${v}`)
		.join('&');
	// S3 paths are signed as sent (each segment encoded once), not normalised.
	const path = uriEncode(decodeURIComponent(input.url.pathname), true);
	const canonical = [
		input.method.toUpperCase(),
		path,
		query,
		canonicalHeaders,
		signedHeaders,
		payloadHash
	].join('\n');
	const scope = `${day}/${creds.region}/${service}/aws4_request`;
	const toSign = ['AWS4-HMAC-SHA256', date, scope, await sha256Hex(canonical)].join('\n');
	const kDate = await hmac(enc.encode('AWS4' + creds.secretAccessKey), day);
	const kRegion = await hmac(kDate, creds.region);
	const kService = await hmac(kRegion, service);
	const kSigning = await hmac(kService, 'aws4_request');
	const signature = hex(await hmac(kSigning, toSign));
	headers['authorization'] =
		`AWS4-HMAC-SHA256 Credential=${creds.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
	delete headers['host'];
	return headers;
}
