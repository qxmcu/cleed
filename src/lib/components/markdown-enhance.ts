// Progressive enhancement for stored, already-sanitised Markdown HTML: copy buttons on code
// blocks, collapsing of code blocks over 30 lines (spec edge case) and syntax highlighting,
// whose code loads only when a block names a language. Runs in the browser only.
export const COLLAPSE_LINES = 30;

export function enhanceMarkdown(node: HTMLElement) {
	const cleanups: (() => void)[] = [];
	for (const pre of Array.from(node.querySelectorAll('pre'))) {
		const code = pre.querySelector('code');
		if (!code || pre.dataset.enhanced) continue;
		pre.dataset.enhanced = '1';
		const wrap = document.createElement('div');
		wrap.className = 'code-wrap';
		pre.replaceWith(wrap);
		wrap.appendChild(pre);

		const copy = document.createElement('button');
		copy.type = 'button';
		copy.className = 'code-copy';
		copy.textContent = 'Copy';
		const onCopy = async () => {
			try {
				await navigator.clipboard.writeText(code.textContent ?? '');
				copy.textContent = 'Copied';
			} catch {
				copy.textContent = 'Copy failed';
			}
			setTimeout(() => (copy.textContent = 'Copy'), 2000);
		};
		copy.addEventListener('click', onCopy);
		cleanups.push(() => copy.removeEventListener('click', onCopy));
		wrap.appendChild(copy);

		const lines = (code.textContent ?? '').split('\n').length;
		if (lines > COLLAPSE_LINES) {
			wrap.classList.add('collapsed');
			const more = document.createElement('button');
			more.type = 'button';
			more.className = 'code-more';
			more.textContent = `Show all ${lines} lines`;
			more.setAttribute('aria-expanded', 'false');
			const onMore = () => {
				const open = wrap.classList.toggle('collapsed') === false;
				more.textContent = open ? 'Show less' : `Show all ${lines} lines`;
				more.setAttribute('aria-expanded', String(open));
			};
			more.addEventListener('click', onMore);
			cleanups.push(() => more.removeEventListener('click', onMore));
			wrap.appendChild(more);
		}
	}
	const tagged = Array.from(node.querySelectorAll<HTMLElement>('pre code[class*="language-"]'));
	if (tagged.length) {
		import('#lib/client/highlight.ts').then((m) => m.highlightAll(tagged)).catch(() => undefined); // plain code stays readable if the chunk fails to load
	}
	return { destroy: () => cleanups.forEach((f) => f()) };
}
