import { loadEditor } from '#lib/server/editor.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, url }) => loadEditor(locals.me, url);
