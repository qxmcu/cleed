// Hands the session that hooks.server.ts already loaded to the Hono API, so /api requests
// don't look the session up twice. Tests call the API directly and fall back to the cookie.
import type { SessionUser } from '../auth/session.ts';

export const requestUsers = new WeakMap<Request, SessionUser | null>();
