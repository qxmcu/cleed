// Link unfurling (CLAUDE.md › Security): https on port 443 only, private and loopback addresses
// blocked (checked again after every redirect, at most 2), 3-second budget, 100 KB read cap.
import { outboundFetch } from '../outbound.ts';

export type LinkMeta = {
	url: string;
	title: string | null;
	description: string | null;
	site: string | null;
};

const MAX_BYTES = 100 * 1024;
const MAX_REDIRECTS = 2;

function ipv4Private(ip: string): boolean {
	const p = ip.split('.').map(Number);
	if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
	const [a, b] = p as [number, number, number, number];
	return (
		a === 0 ||
		a === 10 ||
		a === 127 ||
		(a === 100 && b >= 64 && b <= 127) ||
		(a === 169 && b === 254) ||
		(a === 172 && b >= 16 && b <= 31) ||
		(a === 192 && b === 168) ||
		(a === 192 && b === 0) ||
		(a === 198 && (b === 18 || b === 19)) ||
		a >= 224
	);
}

function ipv6Private(ip: string): boolean {
	const s = ip.toLowerCase().replace(/^\[|\]$/g, '');
	if (s === '::' || s === '::1') return true;
	const v4 = /::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(s);
	if (v4) return ipv4Private(v4[1]!);
	return (
		/^(fc|fd|fe8|fe9|fea|feb|ff)/.test(s) || s.startsWith('64:ff9b') || s.startsWith('2001:db8')
	);
}

export function isPrivateAddress(ip: string): boolean {
	return ip.includes(':') ? ipv6Private(ip) : ipv4Private(ip);
}

/** Structural URL check: https, port 443, no credentials, no internal-looking host. */
export function urlAllowed(raw: string): URL | null {
	let u: URL;
	try {
		u = new URL(raw);
	} catch {
		return null;
	}
	if (u.protocol !== 'https:' || (u.port !== '' && u.port !== '443') || u.username || u.password)
		return null;
	const host = u.hostname.toLowerCase();
	if (!host.includes('.') || /(^|\.)(localhost|local|internal|lan|home|corp|intranet)$/.test(host))
		return null;
	if (/^[\d.]+$/.test(host) || host.startsWith('[')) {
		if (isPrivateAddress(host)) return null;
	}
	return u;
}

async function resolvesPublic(env: Env, host: string): Promise<boolean> {
	if (/^[\d.]+$/.test(host) || host.startsWith('[')) return !isPrivateAddress(host);
	const answers: string[] = [];
	for (const type of ['A', 'AAAA']) {
		const res = await outboundFetch(
			env,
			`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(host)}&type=${type}`,
			{ headers: { accept: 'application/dns-json' } },
			1500
		);
		if (!res.ok) return false;
		const body = (await res.json()) as { Answer?: { type: number; data: string }[] };
		for (const a of body.Answer ?? []) if (a.type === 1 || a.type === 28) answers.push(a.data);
	}
	return answers.length > 0 && answers.every((ip) => !isPrivateAddress(ip));
}

async function readCapped(res: Response): Promise<string> {
	const reader = res.body?.getReader();
	if (!reader) return '';
	const chunks: Uint8Array[] = [];
	let total = 0;
	while (total < MAX_BYTES) {
		const { done, value } = await reader.read();
		if (done) break;
		chunks.push(value);
		total += value.byteLength;
	}
	await reader.cancel().catch(() => {});
	const all = new Uint8Array(Math.min(total, MAX_BYTES));
	let at = 0;
	for (const c of chunks) {
		const take = Math.min(c.byteLength, all.length - at);
		all.set(c.subarray(0, take), at);
		at += take;
		if (at >= all.length) break;
	}
	return new TextDecoder().decode(all);
}

const NAMED: Record<string, string> = {
	amp: '&',
	lt: '<',
	gt: '>',
	quot: '"',
	apos: "'",
	nbsp: ' ',
	ndash: '–',
	mdash: '—',
	hellip: '…',
	lsquo: '‘',
	rsquo: '’',
	ldquo: '“',
	rdquo: '”'
};

/** Decodes named and numeric (&#8217; and &#x2019;) entities (M7). */
export const decodeEntities = (s: string) =>
	s.replace(/&(#x[0-9a-f]{1,6}|#[0-9]{1,7}|[a-z]{2,8});/gi, (m, e: string) => {
		if (e[0] === '#') {
			const code =
				e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
			return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff)
				? String.fromCodePoint(code)
				: m;
		}
		return NAMED[e.toLowerCase()] ?? m;
	});

// A whole <meta ...> tag, where quoted attribute values may contain ">".
const META_TAG = /<meta\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi;
const ATTR = /([a-z:_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi;

/** The content of <meta property|name="prop">, with the quote it opened with kept intact (M7). */
export function meta(html: string, prop: string): string | null {
	for (const tag of html.matchAll(META_TAG)) {
		const attrs = new Map<string, string>();
		for (const a of tag[0].matchAll(ATTR))
			attrs.set(a[1]!.toLowerCase(), a[2] ?? a[3] ?? a[4] ?? '');
		const key = (attrs.get('property') ?? attrs.get('name') ?? '').toLowerCase();
		if (key !== prop.toLowerCase()) continue;
		const content = attrs.get('content');
		if (!content) return null;
		const text = Array.from(decodeEntities(content).replace(/\s+/g, ' ').trim());
		return text.length ? text.slice(0, 200).join('') : null;
	}
	return null;
}

async function safeFetchDocument(
	env: Env,
	raw: string,
	mediaTypes: readonly string[]
): Promise<{ url: URL; html: string } | null> {
	const deadline = Date.now() + 3000;
	let url = urlAllowed(raw);
	for (let hop = 0; url && hop <= MAX_REDIRECTS; hop++) {
		if (Date.now() > deadline) return null;
		try {
			if (!(await resolvesPublic(env, url.hostname))) return null;
			const res = await outboundFetch(
				env,
				url.toString(),
				{ redirect: 'manual', headers: { accept: mediaTypes.join(', ') } },
				Math.max(deadline - Date.now(), 1)
			);
			if (res.status >= 300 && res.status < 400) {
				const loc = res.headers.get('location');
				url = loc ? urlAllowed(new URL(loc, url).toString()) : null;
				continue;
			}
			const type = res.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
			if (!res.ok || !type || !mediaTypes.includes(type)) return null;
			return { url, html: await readCapped(res) };
		} catch {
			return null;
		}
	}
	return null;
}

export function safeFetchHtml(env: Env, raw: string) {
	return safeFetchDocument(env, raw, ['text/html']);
}

export async function testFeedFetch(env: Env, raw: string): Promise<boolean> {
	const response = await safeFetchDocument(env, raw, [
		'application/rss+xml',
		'application/atom+xml',
		'application/rdf+xml',
		'application/xml',
		'text/xml'
	]);
	return !!response && /<(?:rss|feed|rdf:RDF)\b/i.test(response.html);
}

export async function unfurl(env: Env, raw: string): Promise<LinkMeta | null> {
	const page = await safeFetchHtml(env, raw);
	if (!page) return null;
	const { url, html } = page;
	const title =
		meta(html, 'og:title') ??
		(/<title[^>]*>([^<]{1,200})<\/title>/i.exec(html)?.[1]?.trim() || null);
	return {
		url: url.toString(),
		title: title ? decodeEntities(title) : null,
		description: meta(html, 'og:description') ?? meta(html, 'description'),
		site: meta(html, 'og:site_name') ?? url.hostname
	};
}
