// "What changed" for a policy page: every version with its date and summary of changes.
import { error } from '@sveltejs/kit';
import { legalDoc } from '#lib/server/legal.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params }) => {
	const doc = legalDoc(params.page);
	if (!doc) error(404, { code: 'not_found', message: 'This page wandered off.' });
	return {
		slug: doc.slug,
		title: doc.title,
		href: doc.slug === 'promises' ? '/promises' : `/legal/${doc.slug}`,
		changelog: doc.changelog
	};
};
