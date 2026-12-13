import { error, redirect } from '@sveltejs/kit';
import { legalDoc } from '#lib/server/legal.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params }) => {
	// The transparency report lives at /transparency (with the live figures).
	if (params.page === 'transparency') redirect(308, '/transparency');
	// Promises has its own address.
	const doc = params.page === 'promises' ? null : legalDoc(params.page);
	if (!doc) error(404, { code: 'not_found', message: 'This page wandered off.' });
	return { doc };
};
