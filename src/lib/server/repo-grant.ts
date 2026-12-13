// The short-lived GitHub/GitLab token for a repo import (onboarding step 3, /verify-builder and
// Settings › Connections › Re-import). Sealed in an HttpOnly cookie for 30 minutes; never stored.
import { parseCookies, setCookie } from './http.ts';
import { seal, unseal } from './keys.ts';
import type { Provider } from './auth/providers.ts';

export const IMPORT_COOKIE = '__Host-cleed_import';
const IMPORT_TTL_MS = 30 * 60_000;
export type ImportGrant = { p: Provider; t: string; u: string; uid: string };

export async function importGrantCookie(env: Env, grant: ImportGrant): Promise<string> {
	return setCookie(
		IMPORT_COOKIE,
		await seal(env.DATA_KEY, IMPORT_COOKIE, grant, IMPORT_TTL_MS),
		IMPORT_TTL_MS / 1000
	);
}

export async function readImportGrant(
	env: Env,
	request: Request,
	userId: string
): Promise<ImportGrant | null> {
	const grant = await unseal<ImportGrant>(
		env.DATA_KEY,
		IMPORT_COOKIE,
		parseCookies(request.headers.get('cookie'))[IMPORT_COOKIE]
	);
	return grant && grant.uid === userId ? grant : null;
}
