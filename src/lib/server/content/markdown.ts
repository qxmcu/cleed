// Write-time Markdown renderer (build-spec › Markdown renderer). Raw HTML is off: any HTML in
// the source is shown as text. Output uses a fixed set of tags and attributes built here, so no
// DOM sanitiser is needed. Rendered twice per save: plain and with swears masked.
import { Marked, type Tokens } from 'marked';
import { swearSpans, maskWord } from './swears.ts';

const ESC: Record<string, string> = {
	'&': '&amp;',
	'<': '&lt;',
	'>': '&gt;',
	'"': '&quot;',
	"'": '&#39;'
};
export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ESC[c]!);

const CODE_LANG = /^[a-z0-9+#-]{1,20}$/;

/** Only http(s) and mailto links survive; everything else renders as plain text. */
export function safeHref(href: string): string | null {
	const h = href.trim();
	if (/^mailto:[^\s<>"']+@[^\s<>"']+$/i.test(h)) return h;
	try {
		const u = new URL(h);
		if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
		if (u.username || u.password) return null;
		return u.toString();
	} catch {
		return null;
	}
}

function embedKind(href: string): 'github' | 'youtube' | null {
	try {
		const u = new URL(href);
		const host = u.hostname.replace(/^www\./, '');
		if (host === 'github.com' && /^\/[\w.-]+\/[\w.-]+\/?$/.test(u.pathname)) return 'github';
		if (host === 'youtu.be' || host === 'youtube.com' || host === 'm.youtube.com') return 'youtube';
		return null;
	} catch {
		return null;
	}
}

function maskedHtml(text: string, extra?: ReadonlySet<string>, defaults = true): string {
	const spans = swearSpans(text, extra, defaults);
	if (!spans.length) return escapeHtml(text);
	let out = '';
	let at = 0;
	for (const s of spans) {
		out += escapeHtml(text.slice(at, s.start));
		out += `<span class="masked">${escapeHtml(maskWord(text.slice(s.start, s.end)))}</span>`;
		at = s.end;
	}
	return out + escapeHtml(text.slice(at));
}

type Mention = Tokens.Generic & { handle: string };

function createRenderer(mask: boolean, extra?: ReadonlySet<string>): Marked {
	const text = (s: string) => (mask || extra?.size ? maskedHtml(s, extra, mask) : escapeHtml(s));
	const m = new Marked({ gfm: true, breaks: true, async: false });
	m.use({
		extensions: [
			{
				name: 'mention',
				level: 'inline',
				start: (src: string) => {
					const i = src.search(/(^|[^\w@])@[A-Za-z0-9_]{3,20}/);
					return i < 0 ? undefined : i + (src[i] === '@' ? 0 : 1);
				},
				tokenizer(src: string) {
					const match = /^@([A-Za-z0-9_]{3,20})(?![\w@])/.exec(src);
					if (!match) return undefined;
					return { type: 'mention', raw: match[0], handle: match[1]! } as Mention;
				},
				renderer(token) {
					const h = (token as Mention).handle;
					return `<a class="mention" href="/@${escapeHtml(h)}">@${escapeHtml(h)}</a>`;
				}
			}
		],
		renderer: {
			html: ({ text: raw }) => escapeHtml(raw),
			text(token) {
				if ('tokens' in token && token.tokens) return this.parser.parseInline(token.tokens);
				return text(token.text);
			},
			codespan: ({ text: code }) => `<code>${escapeHtml(code)}</code>`,
			code({ text: code, lang }) {
				const l = (lang ?? '').trim().toLowerCase();
				const cls = CODE_LANG.test(l) ? ` class="language-${l}"` : '';
				return `<pre><code${cls}>${escapeHtml(code)}</code></pre>\n`;
			},
			link({ href, tokens }) {
				const inner = this.parser.parseInline(tokens);
				const safe = safeHref(href);
				if (!safe) return inner;
				const kind = embedKind(safe);
				const cls = kind ? ` class="embed embed-${kind}"` : '';
				return `<a${cls} href="${escapeHtml(safe)}" rel="nofollow ugc noopener noreferrer" target="_blank">${inner}</a>`;
			},
			image({ href, text: alt }) {
				// Images come from the uploader, never from Markdown: show the link instead.
				const safe = safeHref(href);
				const label = text(alt || href);
				return safe
					? `<a href="${escapeHtml(safe)}" rel="nofollow ugc noopener noreferrer" target="_blank">${label}</a>`
					: label;
			},
			heading({ tokens, depth }) {
				const d = Math.min(Math.max(depth + 1, 2), 4);
				return `<h${d}>${this.parser.parseInline(tokens)}</h${d}>\n`;
			},
			checkbox: ({ checked }) => `<input type="checkbox" disabled${checked ? ' checked' : ''}> `
		}
	});
	return m;
}

let plain: Marked | null = null;
let masked: Marked | null = null;

export function renderMarkdown(
	source: string,
	opts: { mask: boolean; extraWords?: string[] }
): string {
	const m = opts.extraWords?.length
		? createRenderer(opts.mask, new Set(opts.extraWords))
		: opts.mask
			? (masked ??= createRenderer(true))
			: (plain ??= createRenderer(false));
	return m.parse(source) as string;
}

/** Handles mentioned in a body (for notifications), lowercased, at most 10. */
export function mentionedHandles(source: string): string[] {
	const out = new Set<string>();
	for (const match of source.matchAll(/(?:^|[^\w@])@([A-Za-z0-9_]{3,20})(?![\w@])/g)) {
		out.add(match[1]!.toLowerCase());
		if (out.size >= 10) break;
	}
	return [...out];
}

/** Plain text for excerpts and search: Markdown syntax stripped, whitespace collapsed. */
export function plainExcerpt(source: string, max = 280): string {
	const t = source
		.replace(/```[\s\S]*?```/g, ' ')
		.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
		.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
		.replace(/[#>*_`~|-]+/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();
	return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}
