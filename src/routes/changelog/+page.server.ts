import { renderMarkdown } from '#lib/server/content/markdown.ts';
import source from '/content/changelog.md?raw';
import type { PageServerLoad } from './$types';

// Rendered once per isolate with the same sanitising renderer as posts.
const html = renderMarkdown(source.trim(), { mask: false });

export const load: PageServerLoad = () => ({ html });
