// URL slugs: lowercase ASCII words joined by hyphens, at most 60 characters.
export function slugify(text: string): string {
	const s = text
		.normalize('NFKD')
		.replace(/[̀-ͯ]/g, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 60)
		.replace(/-+$/, '');
	return s || 'post';
}
