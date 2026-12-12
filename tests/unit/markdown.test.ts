// Write-time Markdown: raw HTML off, allowlisted output, masking, mentions.
import { describe, expect, it } from 'vitest';
import {
	mentionedHandles,
	plainExcerpt,
	renderMarkdown,
	safeHref
} from '#lib/server/content/markdown.ts';
import { maskText, swearSpans } from '#lib/server/content/swears.ts';

const r = (s: string, mask = false) => renderMarkdown(s, { mask });
const ALLOWED = new Set([
	'p',
	'a',
	'em',
	'strong',
	'del',
	'code',
	'pre',
	'h2',
	'h3',
	'h4',
	'ul',
	'ol',
	'li',
	'blockquote',
	'table',
	'thead',
	'tbody',
	'tr',
	'th',
	'td',
	'br',
	'hr',
	'span',
	'input'
]);

function tags(html: string) {
	return [...html.matchAll(/<\/?([a-z0-9]+)/gi)].map((m) => m[1]!.toLowerCase());
}

describe('renderMarkdown security', () => {
	const attacks = [
		'<script>alert(1)</script>',
		'<img src=x onerror=alert(1)>',
		'[x](javascript:alert(1))',
		'[x](JaVaScRiPt:alert(1))',
		'[x](data:text/html;base64,PHNjcmlwdD4=)',
		'![x](javascript:alert(1))',
		'<a href="javascript:alert(1)">x</a>',
		'<iframe src="https://evil.example"></iframe>',
		'[x](https://a.example "title\\" onmouseover=\\"alert(1))',
		'```html\n<script>alert(1)</script>\n```',
		'`<b>x</b>`',
		'<svg onload=alert(1)>',
		'> <style>body{}</style>',
		'| a |\n|---|\n| <script>x</script> |'
	];
	for (const a of attacks) {
		it(`neutralises ${JSON.stringify(a).slice(0, 50)}`, () => {
			const html = r(a);
			for (const t of tags(html)) expect(ALLOWED.has(t), `tag ${t} in ${html}`).toBe(true);
			const openTags = html.match(/<[a-z][^>]*>/gi) ?? [];
			for (const t of openTags) {
				expect(t).not.toMatch(/\son\w+=/i);
				expect(t).not.toMatch(/href="(?!https?:|mailto:|\/@)/i);
				expect(t.toLowerCase()).not.toContain('javascript:');
				expect(t).not.toMatch(/\s(src|style)=/i);
			}
			expect(html).not.toContain('<script');
		});
	}

	it('keeps safe links with rel and target', () => {
		expect(r('[site](https://example.com/a?b=1)')).toBe(
			'<p><a href="https://example.com/a?b=1" rel="nofollow ugc noopener noreferrer" target="_blank">site</a></p>\n'
		);
	});
	it('renders YouTube as a link card, never an embed', () => {
		const html = r('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
		expect(html).toContain('class="embed embed-youtube"');
		expect(html).not.toContain('<iframe');
	});
	it('marks GitHub repo links as embeds', () => {
		expect(r('<https://github.com/asha/weather-cli>')).toContain('class="embed embed-github"');
	});
	it('shows Markdown images as links, never <img>', () => {
		expect(r('![shot](https://example.com/a.png)')).not.toContain('<img');
	});
	it('keeps the code language as a class for highlighting', () => {
		expect(r('```ts\nconst a = 1;\n```')).toContain(
			'<pre><code class="language-ts">const a = 1;</code></pre>'
		);
	});
	it('demotes headings so a post never has an h1', () => {
		expect(r('# Big')).toBe('<h2>Big</h2>\n');
	});
	it('links mentions', () => {
		expect(r('hi @asha_builds!')).toContain(
			'<a class="mention" href="/@asha_builds">@asha_builds</a>'
		);
		expect(mentionedHandles('hi @Asha_builds and @nikhil_p, mail a@b.com')).toEqual([
			'asha_builds',
			'nikhil_p'
		]);
	});
});

describe('swear masking', () => {
	it('masks English swears, spacing and l33t tricks', () => {
		expect(maskText('what the fuck')).toBe('what the f***');
		expect(maskText('f u c k this')).not.toContain('f u c k');
		expect(maskText('sh1t happens')).not.toContain('sh1t');
	});
	it('masks Hinglish and Manglish words from the Cleed list', () => {
		expect(maskText('kya chutiya bug hai')).toBe('kya c****** bug hai');
		expect(maskText('ente myre')).toBe('ente m***');
	});
	it('leaves clean words alone (Scunthorpe-style false positives)', () => {
		for (const w of [
			'Scunthorpe',
			'classic assessment',
			'cocktail',
			'Dickens',
			'grape',
			'shitake? no, shiitake'
		]) {
			expect(maskText(w)).toBe(w);
		}
	});
	it('handles emoji before a swear', () => {
		expect(maskText('🚀🚀 fuck')).toBe('🚀🚀 f***');
	});
	it('masks inside rendered HTML text but never inside code or URLs', () => {
		const html = r('this is shit\n\n`shit` [shit](https://example.com/shit)', true);
		expect(html).toContain('<span class="masked">s***</span>');
		expect(html).toContain('<code>shit</code>');
		expect(html).toContain('href="https://example.com/shit"');
		expect(r('this is shit')).not.toContain('masked');
	});
	it('reports spans for clean text as empty', () => {
		expect(swearSpans('all good here')).toEqual([]);
	});
});

describe('plainExcerpt', () => {
	it('strips Markdown and trims', () => {
		expect(plainExcerpt('## Hi\n\n**bold** [link](https://x.y)\n```\ncode\n```')).toBe(
			'Hi bold link'
		);
		expect(plainExcerpt('a'.repeat(300), 10)).toBe('aaaaaaaaa…');
	});
});

describe('safeHref', () => {
	it('keeps http(s) and mailto links', () => {
		expect(safeHref('https://example.com/a?b=1')).toBe('https://example.com/a?b=1');
		expect(safeHref('mailto:hi@example.com')).toBe('mailto:hi@example.com');
	});
	it('refuses other schemes and embedded credentials', () => {
		expect(safeHref('javascript:alert(1)')).toBeNull();
		expect(safeHref('data:text/html,hi')).toBeNull();
		expect(safeHref('https://user:pw@example.com')).toBeNull();
		expect(safeHref('/relative')).toBeNull();
	});
});
