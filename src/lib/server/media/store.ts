// Image storage behind one small interface (put / get / delete), so the backend can change
// without touching features. Today: a private Backblaze B2 bucket through its S3-compatible API
// (R2 needs a card on the account). An R2 binding (MEDIA) still works when no B2 settings exist,
// which keeps local tests and a later move to R2 simple.
import { outboundUrl } from '../outbound.ts';
import { sha256Hex, signRequest, type SigV4Credentials } from './sigv4.ts';

export type StoredObject = { body: ReadableStream | ArrayBuffer; contentType: string | null };

export interface MediaStore {
	readonly kind: 'b2' | 'r2';
	put(key: string, bytes: Uint8Array, contentType: string): Promise<void>;
	/** The object, or null when it doesn't exist. */
	get(key: string): Promise<StoredObject | null>;
	/** Deleting a key that doesn't exist is not an error. */
	delete(key: string): Promise<void>;
}

/**
 * A storage failure. `capped` marks the provider refusing because a free-tier cap or limit was
 * reached (Backblaze answers 403 with a *_cap_exceeded code, or 429): uploads pause for the day.
 */
export class StorageError extends Error {
	constructor(
		message: string,
		readonly status: number,
		readonly capped: boolean
	) {
		super(message);
		this.name = 'StorageError';
	}
}

export const MEDIA_KEY = /^[a-f0-9]{64}\.(webp|png|jpg|gif)$/;

type B2Env = Pick<
	Env,
	'B2_KEY_ID' | 'B2_APP_KEY' | 'B2_BUCKET' | 'B2_ENDPOINT' | 'B2_REGION' | 'APP_ENV' | 'STUB_ORIGIN'
>;

export function b2Configured(env: Partial<B2Env>): boolean {
	return !!(env.B2_KEY_ID && env.B2_APP_KEY && env.B2_BUCKET && env.B2_ENDPOINT && env.B2_REGION);
}

/** Called once per B2 request with the operation, so usage can be counted. */
export type CallCounter = (op: 'put' | 'get' | 'delete') => void;

export function b2Store(env: B2Env, count: CallCounter = () => {}): MediaStore {
	const host = env.B2_ENDPOINT!.replace(/^https?:\/\//, '').replace(/\/+$/, '');
	const creds: SigV4Credentials = {
		accessKeyId: env.B2_KEY_ID!,
		secretAccessKey: env.B2_APP_KEY!,
		region: env.B2_REGION!
	};
	const objectUrl = (key: string) => {
		if (!MEDIA_KEY.test(key)) throw new StorageError('Bad media key', 400, false);
		return new URL(`https://${host}/${encodeURIComponent(env.B2_BUCKET!)}/${key}`);
	};
	const send = async (
		method: string,
		key: string,
		body?: Uint8Array,
		headers: Record<string, string> = {}
	) => {
		const url = objectUrl(key);
		const signed = await signRequest(creds, {
			method,
			url,
			headers,
			payloadHash: body ? await sha256Hex(body) : undefined
		});
		try {
			// In development every outside call goes to the local stub server (outbound.ts).
			return await fetch(outboundUrl(env, url.toString()), {
				method,
				headers: signed,
				body: body as Uint8Array<ArrayBuffer> | undefined,
				signal: AbortSignal.timeout(method === 'PUT' ? 10_000 : 5000)
			});
		} catch (err) {
			throw new StorageError(
				`B2 ${method} failed: ${String(err)} ${String((err as { cause?: unknown }).cause ?? '')}`,
				0,
				false
			);
		}
	};
	const failure = async (res: Response, op: string) => {
		const text = (await res.text().catch(() => '')).slice(0, 2000);
		const capped =
			res.status === 429 || (res.status === 403 && /cap_exceeded|CapExceeded|exceeded/i.test(text));
		return new StorageError(`B2 ${op} ${res.status}`, res.status, capped);
	};
	return {
		kind: 'b2',
		async put(key, bytes, contentType) {
			count('put');
			// fetch sets Content-Length from the body itself.
			const res = await send('PUT', key, bytes, { 'content-type': contentType });
			if (!res.ok) throw await failure(res, 'put');
			await res.body?.cancel();
		},
		async get(key) {
			count('get');
			const res = await send('GET', key);
			if (res.status === 404) {
				await res.body?.cancel();
				return null;
			}
			if (!res.ok || !res.body) throw await failure(res, 'get');
			return { body: res.body, contentType: res.headers.get('content-type') };
		},
		async delete(key) {
			count('delete');
			const res = await send('DELETE', key);
			if (!res.ok && res.status !== 404) throw await failure(res, 'delete');
			await res.body?.cancel();
		}
	};
}

export function r2Store(bucket: R2Bucket): MediaStore {
	return {
		kind: 'r2',
		async put(key, bytes, contentType) {
			await bucket.put(key, bytes, { httpMetadata: { contentType } });
		},
		async get(key) {
			const obj = await bucket.get(key);
			if (!obj) return null;
			return { body: obj.body, contentType: obj.httpMetadata?.contentType ?? null };
		},
		async delete(key) {
			await bucket.delete(key);
		}
	};
}

/** The configured store: B2 when its settings exist, else an R2 binding, else none. */
export function mediaStore(env: Env, count?: CallCounter): MediaStore | null {
	if (b2Configured(env)) return b2Store(env, count);
	if (env.MEDIA) return r2Store(env.MEDIA);
	return null;
}

export function storageKind(env: Env): 'b2' | 'r2' | null {
	return b2Configured(env) ? 'b2' : env.MEDIA ? 'r2' : null;
}

/** Uploads are on: the flag, a storage backend and the media host are all set. */
export function uploadsEnabled(env: Env): boolean {
	return env.UPLOADS_ENABLED === 'true' && storageKind(env) !== null && !!env.MEDIA_ORIGIN;
}
