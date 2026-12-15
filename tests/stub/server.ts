// Local stand-in for every outside service Cleed talks to, used by Vitest API tests and
// Playwright. The Worker reaches it through STUB_ORIGIN (see src/lib/server/outbound.ts):
// a request for https://github.com/login/oauth/authorize arrives here as
// /github.com/login/oauth/authorize.
//
// Who signs in is set per browser context with a `stub_identity` cookie (base64url JSON),
// or per request with `?as=` (same encoding). Recorded calls are readable at /__log.
import { createHash, randomBytes } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';

export type StubRepo = {
	name: string;
	description?: string | null;
	fork?: boolean;
	size?: number;
	pushed_at?: string;
	private?: boolean;
	language?: string | null;
	html_url?: string;
	topics?: string[];
};

export type StubIdentity = {
	id: string;
	login?: string;
	name?: string;
	email?: string | null;
	verified?: boolean;
	cancel?: boolean;
	repos?: StubRepo[];
};

type Code = {
	host: string;
	identity: StubIdentity;
	challenge: string;
	redirectUri: string;
	clientId: string;
};

const codes = new Map<string, Code>();
const tokens = new Map<string, { host: string; identity: StubIdentity }>();
const log: {
	kind: string;
	path: string;
	headers: Record<string, string>;
	body: string;
	at: number;
}[] = [];

export const encodeIdentity = (i: StubIdentity) =>
	Buffer.from(JSON.stringify(i)).toString('base64url');
const decodeIdentity = (s: string | undefined | null): StubIdentity | null => {
	if (!s) return null;
	try {
		return JSON.parse(Buffer.from(s, 'base64url').toString('utf8')) as StubIdentity;
	} catch {
		return null;
	}
};

function cookie(req: IncomingMessage, name: string): string | undefined {
	for (const part of (req.headers.cookie ?? '').split(';')) {
		const [k, ...v] = part.trim().split('=');
		if (k === name) return decodeURIComponent(v.join('='));
	}
	return undefined;
}

async function readBody(req: IncomingMessage): Promise<Buffer> {
	const chunks: Buffer[] = [];
	for await (const c of req) chunks.push(c as Buffer);
	return Buffer.concat(chunks);
}

function json(res: ServerResponse, status: number, body: unknown) {
	res.writeHead(status, { 'content-type': 'application/json' });
	res.end(JSON.stringify(body));
}

const AUTHORIZE = new Set([
	'/github.com/login/oauth/authorize',
	'/accounts.google.com/o/oauth2/v2/auth',
	'/discord.com/oauth2/authorize',
	'/gitlab.com/oauth/authorize'
]);
const TOKEN = new Set([
	'/github.com/login/oauth/access_token',
	'/oauth2.googleapis.com/token',
	'/discord.com/api/oauth2/token',
	'/gitlab.com/oauth/token'
]);

function bearer(req: IncomingMessage) {
	const h = req.headers.authorization ?? '';
	const t = h.startsWith('Bearer ') ? h.slice(7) : '';
	return tokens.get(t) ?? null;
}

function githubRepo(r: StubRepo, owner: string) {
	return {
		name: r.name,
		full_name: `${owner}/${r.name}`,
		description: r.description ?? null,
		fork: r.fork ?? false,
		size: r.size ?? 120,
		pushed_at: r.pushed_at ?? new Date().toISOString(),
		private: r.private ?? false,
		visibility: r.private ? 'private' : 'public',
		language: r.language ?? null,
		topics: r.topics ?? [],
		html_url: r.html_url ?? `https://github.com/${owner}/${r.name}`
	};
}

export async function handle(req: IncomingMessage, res: ServerResponse) {
	const url = new URL(req.url ?? '/', 'http://stub');
	const path = url.pathname;
	const body =
		req.method === 'POST' || req.method === 'PUT' ? await readBody(req) : Buffer.alloc(0);
	log.push({
		kind: path.split('/')[1] ?? '',
		path: path + url.search,
		headers: Object.fromEntries(Object.entries(req.headers).map(([k, v]) => [k, String(v)])),
		body: body.toString('base64'),
		at: Date.now()
	});

	if (path === '/__log') {
		const since = Number(url.searchParams.get('since') ?? 0);
		const host = url.searchParams.get('host');
		return json(
			res,
			200,
			log.filter((l) => l.at >= since && l.kind !== '__log' && (!host || l.kind === host))
		);
	}
	if (path === '/__health') return json(res, 200, { ok: true });

	if (AUTHORIZE.has(path)) {
		const identity =
			decodeIdentity(url.searchParams.get('as')) ?? decodeIdentity(cookie(req, 'stub_identity'));
		const redirectUri = url.searchParams.get('redirect_uri') ?? '';
		const state = url.searchParams.get('state') ?? '';
		const target = new URL(redirectUri);
		target.searchParams.set('state', state);
		if (!identity || identity.cancel) {
			target.searchParams.set('error', 'access_denied');
		} else {
			const code = randomBytes(12).toString('hex');
			codes.set(code, {
				host: path.split('/')[1]!,
				identity,
				challenge: url.searchParams.get('code_challenge') ?? '',
				redirectUri,
				clientId: url.searchParams.get('client_id') ?? ''
			});
			target.searchParams.set('code', code);
		}
		res.writeHead(302, { location: target.toString() });
		return res.end();
	}

	if (TOKEN.has(path)) {
		const form = new URLSearchParams(body.toString());
		const code = codes.get(form.get('code') ?? '');
		codes.delete(form.get('code') ?? '');
		const verifier = form.get('code_verifier') ?? '';
		const challenge = createHash('sha256').update(verifier).digest('base64url');
		if (!code || code.challenge !== challenge || code.redirectUri !== form.get('redirect_uri')) {
			return json(res, 400, { error: 'invalid_grant' });
		}
		const token = randomBytes(16).toString('hex');
		tokens.set(token, { host: code.host, identity: code.identity });
		return json(res, 200, { access_token: token, token_type: 'bearer' });
	}

	if (path === '/api.github.com/user') {
		const t = bearer(req);
		if (!t) return json(res, 401, {});
		const i = t.identity;
		return json(res, 200, {
			id: Number(i.id),
			login: i.login ?? `gh${i.id}`,
			name: i.name ?? null
		});
	}
	if (path === '/api.github.com/user/emails') {
		const t = bearer(req);
		if (!t) return json(res, 401, {});
		const i = t.identity;
		return json(
			res,
			200,
			i.email ? [{ email: i.email, primary: true, verified: i.verified !== false }] : []
		);
	}
	if (path === '/api.github.com/user/repos') {
		const t = bearer(req);
		if (!t) return json(res, 401, {});
		// GitHub refuses `type` together with `visibility` or `affiliation` (422).
		const q = new URL(req.url ?? '/', 'http://stub').searchParams;
		if (q.has('type') && (q.has('visibility') || q.has('affiliation')))
			return json(res, 422, { message: 'Validation Failed' });
		const owner = t.identity.login ?? `gh${t.identity.id}`;
		return json(
			res,
			200,
			(t.identity.repos ?? []).map((r) => githubRepo(r, owner))
		);
	}
	if (path === '/openidconnect.googleapis.com/v1/userinfo') {
		const t = bearer(req);
		if (!t) return json(res, 401, {});
		const i = t.identity;
		return json(res, 200, {
			sub: i.id,
			email: i.email ?? null,
			email_verified: i.verified !== false,
			name: i.name ?? null
		});
	}
	if (path === '/discord.com/api/users/@me') {
		const t = bearer(req);
		if (!t) return json(res, 401, {});
		const i = t.identity;
		return json(res, 200, {
			id: i.id,
			username: i.login ?? `dc${i.id}`,
			global_name: i.name ?? null,
			email: i.email ?? null,
			verified: i.verified !== false
		});
	}
	if (path === '/gitlab.com/api/v4/user') {
		const t = bearer(req);
		if (!t) return json(res, 401, {});
		const i = t.identity;
		return json(res, 200, {
			id: Number(i.id),
			username: i.login ?? `gl${i.id}`,
			name: i.name ?? null,
			email: i.email ?? null,
			confirmed_at: i.verified === false ? null : '2024-01-01T00:00:00Z'
		});
	}
	const gl = path.match(/^\/gitlab\.com\/api\/v4\/users\/(\d+)\/projects$/);
	if (gl) {
		const t = bearer(req);
		if (!t) return json(res, 401, {});
		return json(
			res,
			200,
			(t.identity.repos ?? []).map((r) => ({
				name: r.name,
				description: r.description ?? null,
				forked_from_project: r.fork ? { id: 1 } : undefined,
				empty_repo: (r.size ?? 1) === 0,
				last_activity_at: r.pushed_at ?? new Date().toISOString(),
				visibility: r.private ? 'private' : 'public',
				topics: r.topics ?? [],
				web_url: r.html_url ?? `https://gitlab.com/${t.identity.login}/${r.name}`
			}))
		);
	}

	if (path === '/challenges.cloudflare.com/turnstile/v0/siteverify') {
		const form = new URLSearchParams(body.toString());
		return json(res, 200, { success: form.get('response') !== 'fail' });
	}

	// Backblaze B2 (S3-compatible API): an in-memory bucket. Requests must be SigV4-signed.
	// A bucket named "capped" answers like a free account over its daily cap; "broken" with 500.
	if (path.startsWith('/s3.stub-1.backblazeb2.com/')) {
		const [bucket, ...rest] = path.slice('/s3.stub-1.backblazeb2.com/'.length).split('/');
		const key = `${bucket}/${rest.join('/')}`;
		if (!(req.headers.authorization ?? '').startsWith('AWS4-HMAC-SHA256 Credential=')) {
			res.writeHead(403, { 'content-type': 'application/xml' });
			return res.end('<Error><Code>AccessDenied</Code></Error>');
		}
		if (bucket === 'capped') {
			res.writeHead(403, { 'content-type': 'application/xml' });
			return res.end(
				'<Error><Code>AccessDenied</Code><Message>transaction_cap_exceeded</Message></Error>'
			);
		}
		if (bucket === 'broken') {
			res.writeHead(500);
			return res.end();
		}
		if (req.method === 'PUT') {
			b2Objects.set(key, { body, type: String(req.headers['content-type'] ?? '') });
			res.writeHead(200);
			return res.end();
		}
		if (req.method === 'DELETE') {
			b2Objects.delete(key);
			res.writeHead(204);
			return res.end();
		}
		const obj = b2Objects.get(key);
		if (!obj) {
			res.writeHead(404, { 'content-type': 'application/xml' });
			return res.end('<Error><Code>NoSuchKey</Code></Error>');
		}
		res.writeHead(200, { 'content-type': obj.type });
		return res.end(obj.body);
	}
	if (path === '/__b2') {
		const key = url.searchParams.get('key') ?? '';
		return json(res, 200, { exists: b2Objects.has(key), keys: [...b2Objects.keys()] });
	}

	// GIPHY: a fixed set. Ids ending in "pg13" are rated pg-13, the rest g.
	if (path.startsWith('/api.giphy.com/v1/gifs')) {
		const gif = (id: string) => ({
			id,
			title: `Stub ${id}`,
			rating: id.endsWith('pg13') ? 'pg-13' : 'g',
			images: { fixed_width: { width: '200', height: '150' } }
		});
		const rest = path.slice('/api.giphy.com/v1/gifs'.length);
		if (rest === '/search' || rest === '/trending') {
			const rating = new URL(req.url ?? '', 'http://x').searchParams.get('rating');
			const ids = ['StubWave1', 'StubParty2', 'StubShip3pg13'].filter(
				(id) => rating !== 'g' || !id.endsWith('pg13')
			);
			return json(res, 200, { data: ids.map(gif), pagination: { total_count: ids.length } });
		}
		const id = rest.slice(1);
		if (id.startsWith('Missing')) return json(res, 404, { data: null });
		return json(res, 200, { data: gif(id) });
	}

	if (path.startsWith('/api.telegram.org/')) {
		const form = body.length ? (JSON.parse(body.toString()) as { chat_id?: string }) : {};
		if (String(form.chat_id ?? '').startsWith('blocked')) {
			return json(res, 403, { ok: false, description: 'Forbidden: bot was blocked by the user' });
		}
		return json(res, 200, { ok: true, result: true });
	}

	if (path.startsWith('/discord.com/api/webhooks/')) {
		if (path.includes('broken')) return json(res, 404, { message: 'Unknown Webhook' });
		res.writeHead(204);
		return res.end();
	}

	if (path.startsWith('/push.stub/')) {
		if (path.includes('gone')) {
			res.writeHead(410);
			return res.end();
		}
		// FCM answers 403 when the VAPID key differs from the one the browser subscribed with.
		if (path.includes('mismatch')) {
			res.writeHead(403, { 'content-type': 'text/plain' });
			return res.end('the key in the authorization header does not correspond to the sender ID');
		}
		res.writeHead(201);
		return res.end();
	}

	if (path === '/cloudflare-dns.com/dns-query') {
		const name = url.searchParams.get('name') ?? '';
		const type = url.searchParams.get('type');
		const ip = name.includes('private')
			? type === 'A'
				? '10.0.0.7'
				: 'fd00::1'
			: type === 'A'
				? '93.184.216.34'
				: '2606:2800:220:1::1';
		return json(res, 200, { Status: 0, Answer: [{ name, type: type === 'A' ? 1 : 28, data: ip }] });
	}
	// Builder site check: tests set the page's cleed-verify code with POST /__site?page=…&code=….
	if (path === '/__site' && req.method === 'POST') {
		sitePages.set(url.searchParams.get('page') ?? '', url.searchParams.get('code') ?? '');
		res.writeHead(204);
		return res.end();
	}
	if (path.startsWith('/site.example/')) {
		const code = sitePages.get(path.slice('/site.example'.length));
		if (code === undefined) return json(res, 404, { error: 'no page' });
		res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
		return res.end(`<html><head><meta name="cleed-verify" content="${code}"></head></html>`);
	}
	if (path.startsWith('/redirect.example/')) {
		const to = url.searchParams.get('to') ?? 'https://unfurl.example/page';
		res.writeHead(302, { location: to });
		return res.end();
	}
	if (path.startsWith('/unfurl.example/')) {
		res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
		return res.end(
			'<html><head><title>Fallback</title><meta property="og:title" content="Weather CLI">' +
				'<meta property="og:description" content="Rain alerts in your terminal">' +
				'<meta property="og:site_name" content="Example"></head><body>hi</body></html>'
		);
	}

	json(res, 404, { error: 'stub: no route', path });
}

const sitePages = new Map<string, string>();
const b2Objects = new Map<string, { body: Buffer; type: string }>();

export function startStub(port: number) {
	const server = createServer((req, res) => {
		handle(req, res).catch((e: unknown) => {
			res.writeHead(500);
			res.end(String(e));
		});
	});
	return new Promise<typeof server>((resolve) =>
		server.listen(port, '127.0.0.1', () => resolve(server))
	);
}

if (import.meta.url === `file://${process.argv[1]}`) {
	const port = Number(process.env.STUB_PORT ?? 4180);
	await startStub(port);
	console.log(`stub listening on ${port}`);
}
