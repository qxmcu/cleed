// A small RSS 2.0 / RSS 1.0 / Atom reader for the news ingest job (it runs in GitHub Actions,
// never in a request). Output is plain text: tags are dropped, entities decoded.

export type FeedEntry = {
	title: string;
	url: string;
	/** The feed's own summary (description / summary), as plain text. */
	summary: string;
	/** The fullest text the feed carries (content:encoded / content, else the summary). */
	content: string;
	publishedAt: number | null;
	categories: string[];
};

const ENTITIES: Record<string, string> = {
	amp: '&',
	lt: '<',
	gt: '>',
	quot: '"',
	apos: "'",
	nbsp: ' ',
	ndash: '–',
	mdash: '—',
	hellip: '…',
	rsquo: '’',
	lsquo: '‘',
	rdquo: '”',
	ldquo: '“'
};

export function decodeEntities(s: string): string {
	return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
		if (e[0] === '#') {
			const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1));
			return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : '';
		}
		return ENTITIES[e.toLowerCase()] ?? m;
	});
}

function unwrap(raw: string): string {
	const cdata = raw.match(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/);
	return cdata ? cdata[1]! : decodeEntities(raw);
}

/** HTML or text to plain paragraphs separated by blank lines. */
export function toPlainText(html: string): string {
	const text = html
		.replace(/<(script|style|iframe|object|svg)[\s\S]*?<\/\1>/gi, '')
		.replace(/<br\s*\/?>/gi, '\n')
		.replace(/<\/(p|div|li|h[1-6]|blockquote|pre|tr)>/gi, '\n\n')
		.replace(/<li[^>]*>/gi, '• ')
		.replace(/<[^>]+>/g, '');
	return decodeEntities(text)
		.split(/\n{2,}/)
		.map((p) => p.replace(/\s+/g, ' ').trim())
		.filter(Boolean)
		.join('\n\n');
}

function tag(block: string, name: string): string | null {
	const re = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i');
	const m = block.match(re);
	return m ? unwrap(m[1]!) : null;
}

function tags(block: string, name: string): string[] {
	const re = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'gi');
	return [...block.matchAll(re)].map((m) => toPlainText(unwrap(m[1]!))).filter(Boolean);
}

function atomLink(block: string): string | null {
	const links = [...block.matchAll(/<link\b([^>]*)\/?>/gi)].map((m) => m[1]!);
	const attr = (a: string, n: string) =>
		a
			.match(new RegExp(`\\b${n}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i'))
			?.slice(2)
			.find(Boolean);
	const alt = links.find((a) => !attr(a, 'rel') || attr(a, 'rel') === 'alternate');
	const href = alt ? attr(alt, 'href') : null;
	return href ? decodeEntities(href) : null;
}

function date(s: string | null): number | null {
	if (!s) return null;
	const t = Date.parse(s.trim());
	return Number.isFinite(t) ? t : null;
}

export function parseFeed(xml: string): FeedEntry[] {
	const atom = /<feed[\s>]/i.test(xml) && /<entry[\s>]/i.test(xml);
	const blocks = [
		...xml.matchAll(atom ? /<entry[\s>][\s\S]*?<\/entry>/gi : /<item[\s>][\s\S]*?<\/item>/gi)
	].map((m) => m[0]);
	const out: FeedEntry[] = [];
	for (const b of blocks) {
		const title = toPlainText(tag(b, 'title') ?? '');
		const url = (atom ? atomLink(b) : (tag(b, 'link') ?? tag(b, 'guid')))?.trim() ?? '';
		if (!title || !/^https?:\/\//i.test(url)) continue;
		const summary = toPlainText(tag(b, atom ? 'summary' : 'description') ?? '');
		const content = toPlainText(tag(b, atom ? 'content' : 'content:encoded') ?? '') || summary;
		const publishedAt = date(
			atom ? (tag(b, 'published') ?? tag(b, 'updated')) : (tag(b, 'pubDate') ?? tag(b, 'dc:date'))
		);
		const categories = atom
			? [...b.matchAll(/<category\b[^>]*\bterm\s*=\s*"([^"]*)"/gi)].map((m) => m[1]!)
			: tags(b, 'category');
		out.push({ title, url, summary, content, publishedAt, categories });
	}
	return out;
}
