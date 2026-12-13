// Policy pages (build-spec › Legal › All policy pages): versioned Markdown files in /legal with a
// front-matter header (title, version, effective date, summary) and a closing Changelog section.
// Bundled at build time and rendered once per isolate with the same sanitising renderer as posts.
import { renderMarkdown } from './content/markdown.ts';

const FILES = import.meta.glob('/legal/*.md', {
	query: '?raw',
	import: 'default',
	eager: true
}) as Record<string, string>;

export type LegalDoc = {
	slug: string;
	title: string;
	version: string;
	effective: string;
	summary: string;
	html: string;
	changelog: { version: string; date: string; text: string }[];
	draft: boolean;
};

/** Order of the index page; Promises lives at /promises. */
export const LEGAL_ORDER = [
	'terms',
	'privacy',
	'guidelines',
	'moderation',
	'ai-content',
	'teens',
	'copyright',
	'grievance',
	'requests',
	'retention',
	'security',
	'moderators',
	'brand',
	'disclaimer',
	'cookies',
	'accessibility',
	'transparency'
] as const;

/** Gives each section heading an id ("Direct messages" → #direct-messages) so pages can link to it. */
function anchorHeadings(html: string): string {
	return html.replace(/<h([234])>(.*?)<\/h\1>/g, (_, d: string, inner: string) => {
		const id = inner
			.replace(/<[^>]+>/g, '')
			.replace(/&[a-z#0-9]+;/gi, '')
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, '-')
			.replace(/^-|-$/g, '');
		return `<h${d} id="${id}">${inner}</h${d}>`;
	});
}

export function parseLegal(slug: string, raw: string): LegalDoc {
	const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(raw.replace(/\r\n/g, '\n'));
	if (!m) throw new Error(`legal/${slug}.md has no front matter`);
	const head: Record<string, string> = {};
	for (const line of m[1]!.split('\n')) {
		const i = line.indexOf(':');
		if (i > 0) head[line.slice(0, i).trim()] = line.slice(i + 1).trim();
	}
	for (const key of ['title', 'version', 'effective', 'summary'])
		if (!head[key]) throw new Error(`legal/${slug}.md is missing ${key}`);
	const [body, log = ''] = m[2]!.split(/\n## Changelog\n/);
	const changelog = [...log.matchAll(/^- \*\*([\d.]+) \(([^)]+)\):\*\* (.+)$/gm)].map((x) => ({
		version: x[1]!,
		date: x[2]!,
		text: x[3]!
	}));
	return {
		slug,
		title: head.title!,
		version: head.version!,
		effective: head.effective!,
		summary: head.summary!,
		html: anchorHeadings(renderMarkdown(body!.trim(), { mask: false })),
		changelog,
		// Every page carries the draft banner until a lawyer has reviewed it.
		draft: head.reviewed !== 'yes'
	};
}

let cache: Map<string, LegalDoc> | null = null;

function all(): Map<string, LegalDoc> {
	if (!cache) {
		cache = new Map();
		for (const [path, raw] of Object.entries(FILES)) {
			const slug = path.replace(/^\/legal\//, '').replace(/\.md$/, '');
			cache.set(slug, parseLegal(slug, raw));
		}
	}
	return cache;
}

export function legalDoc(slug: string): LegalDoc | null {
	return all().get(slug) ?? null;
}

export function legalIndex() {
	return LEGAL_ORDER.flatMap((s) => {
		const d = legalDoc(s);
		return d ? [{ slug: s, title: d.title, summary: d.summary, version: d.version }] : [];
	});
}
