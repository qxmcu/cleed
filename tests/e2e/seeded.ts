// Seeded members for e2e tests: rows straight into the local D1 the preview server uses, and a
// session cookie, so a test can skip OAuth and onboarding.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import type { BrowserContext } from '@playwright/test';
import { keyedHash, randomToken } from '../../src/lib/server/keys.ts';
import { ulid } from '../../src/lib/shared/ulid.ts';

export type Person = { id: string; token: string; sid: string; handle: string };

export function d1(command: string) {
	return execFileSync(
		'pnpm',
		['exec', 'wrangler', 'd1', 'execute', 'cleed-db', '--local', '--json', '--command', command],
		{ encoding: 'utf8' }
	);
}

export async function people(
	names: string[],
	opts: {
		roles?: Record<string, string>;
		ages?: Record<string, '14-17' | '18+'>;
		extra?: string[];
	} = {}
) {
	const key = parseEnv(readFileSync('.dev.vars', 'utf8')).DATA_KEY!;
	const now = Date.now();
	const list: Person[] = await Promise.all(
		names.map(async (name) => {
			const id = ulid();
			const token = randomToken(32);
			return {
				id,
				token,
				sid: await keyedHash(key, 'session', token),
				handle: name + id.slice(-8).toLowerCase()
			};
		})
	);
	const sql = [
		...list.flatMap((u, i) => [
			`INSERT INTO users (id, handle, display_name, status, role, age_band, onboarding_step, created_at, post_count, terms_version, privacy_version, prefs)
			 VALUES ('${u.id}','${u.handle}','${u.handle}','active','${opts.roles?.[names[i]!] ?? 'member'}','${opts.ages?.[names[i]!] ?? '18+'}',6,${now - 864000000},5,'1.0','1.0','{"quietHours":{"enabled":false,"start":"22:00","end":"08:00"}}')`,
			`INSERT INTO sessions (id, user_id, device, expires_at, last_seen) VALUES ('${u.sid}','${u.id}','test',${now + 86400000},${now})`,
			`INSERT INTO consents (id, user_id, type, version, action, method, created_at) VALUES ('${ulid()}','${u.id}','content_ack','1.0','given','dialog',${now})`
		]),
		...(opts.extra ?? [])
	].join('; ');
	// Parallel test workers can hit a busy local database; retry a few times.
	for (let attempt = 1; ; attempt++) {
		try {
			execFileSync(
				'pnpm',
				['exec', 'wrangler', 'd1', 'execute', 'cleed-db', '--local', '--command', sql],
				{
					stdio: 'pipe'
				}
			);
			break;
		} catch (err) {
			if (attempt >= 4) throw err;
			await new Promise((r) => setTimeout(r, 500 * attempt));
		}
	}
	return list;
}

export async function signInAs(context: BrowserContext, origin: string, person: Person) {
	await context.addCookies([
		{
			name: '__Host-cleed_session',
			value: person.token,
			domain: new URL(origin).hostname,
			path: '/',
			secure: true,
			httpOnly: true,
			sameSite: 'Lax'
		}
	]);
}
