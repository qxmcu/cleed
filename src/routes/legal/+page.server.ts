import { legalIndex } from '#lib/server/legal.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = () => ({ pages: legalIndex() });
