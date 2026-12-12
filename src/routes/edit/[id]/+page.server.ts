import { loadEditor } from '#lib/server/editor.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, url, params }) =>
	loadEditor(locals.me, url, params.id);
