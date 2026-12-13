// Writes .dev.vars for local runs and CI: development mode, every outside service pointed at
// the stub server (tests/stub/server.ts on port 4180), and throwaway keys made fresh each time.
// Usage: node --experimental-strip-types scripts/test-dev-vars.ts [--force]
import { existsSync, writeFileSync } from 'node:fs';
import { generateKeyPairSync, randomBytes } from 'node:crypto';

if (existsSync('.dev.vars') && !process.argv.includes('--force')) {
	console.log('.dev.vars exists; pass --force to replace it');
	process.exit(0);
}
const vapid = JSON.stringify(
	generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).privateKey.export({ format: 'jwk' })
);
const vars: Record<string, string> = {
	APP_ENV: 'development',
	PUBLIC_ORIGIN: 'http://localhost:4173',
	STUB_ORIGIN: 'http://127.0.0.1:4180',
	DATA_KEY: randomBytes(32).toString('base64'),
	GITHUB_CLIENT_ID: 'gh-id',
	GITHUB_CLIENT_SECRET: 'gh-secret',
	GOOGLE_CLIENT_ID: 'go-id',
	GOOGLE_CLIENT_SECRET: 'go-secret',
	DISCORD_CLIENT_ID: 'dc-id',
	DISCORD_CLIENT_SECRET: 'dc-secret',
	GITLAB_CLIENT_ID: 'gl-id',
	GITLAB_CLIENT_SECRET: 'gl-secret',
	TELEGRAM_BOT_TOKEN: '123:test',
	TELEGRAM_BOT_USERNAME: 'cleed_test_bot',
	TELEGRAM_WEBHOOK_SECRET: randomBytes(16).toString('hex'),
	TURNSTILE_SITE_KEY: '',
	TURNSTILE_SECRET_KEY: 'stub',
	VAPID_PRIVATE_KEY: vapid,
	JOBS_HMAC_KEY: randomBytes(32).toString('hex'),
	TEEN_SIGNUP_ENABLED: 'true'
};
writeFileSync(
	'.dev.vars',
	Object.entries(vars)
		// dotenv keeps single-quoted values literally; double quotes would leave \" escapes in JSON.
		.map(([k, v]) => `${k}='${v}'`)
		.join('\n') + '\n'
);
console.log('.dev.vars written for tests');
