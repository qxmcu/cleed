// POST /auth/signout and POST /auth/signout-all (CSRF is checked in hooks.server.ts).
import { Db } from '../db.ts';
import { redirect } from '../http.ts';
import {
	clearSessionCookie,
	deleteAllSessions,
	deleteSession,
	loadSession,
	sessionTokenFrom
} from './session.ts';

export async function signOut(env: Env, request: Request): Promise<Response> {
	await deleteSession(env, sessionTokenFrom(request));
	return redirect('/', [clearSessionCookie()]);
}

export async function signOutEverywhere(env: Env, request: Request): Promise<Response> {
	const user = await loadSession(env, new Db(env.DB), sessionTokenFrom(request));
	if (user) await deleteAllSessions(env, user.id);
	return redirect('/', [clearSessionCookie()]);
}
