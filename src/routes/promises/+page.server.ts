import { error } from '@sveltejs/kit';
import { legalDoc } from '#lib/server/legal.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = () => {
	const doc = legalDoc('promises');
	if (!doc) error(404, { code: 'not_found', message: 'This page wandered off.' });
	return { doc };
};
