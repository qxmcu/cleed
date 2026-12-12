import { env } from 'cloudflare:workers';
import { signOut } from '#lib/server/auth/signout.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = ({ request }) => signOut(env, request);
