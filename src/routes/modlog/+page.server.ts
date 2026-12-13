import { env } from 'cloudflare:workers';
import { Db } from '#lib/server/db.ts';
import { publicModlog } from '#lib/server/moderation/queries.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ url }) => publicModlog(new Db(env.DB), url.searchParams);
