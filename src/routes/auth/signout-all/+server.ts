import { env } from 'cloudflare:workers';
import { signOutEverywhere } from '#lib/server/auth/signout.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = ({ request }) => signOutEverywhere(env, request);
