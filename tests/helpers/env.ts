// A real local D1 (Miniflare, so rows_read is real) and a full Env for API tests.
import { cpSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inject } from 'vitest';
import { getPlatformProxy } from 'wrangler';

export const STUB_ORIGIN = 'http://127.0.0.1:4181';
export const TEST_DATA_KEY = Buffer.alloc(32, 9).toString('base64');

const okLimiter = { limit: async () => ({ success: true }) };

export type TestEnv = Env & { waits: Promise<unknown>[] };

export async function createTestEnv(overrides: Partial<Env> = {}) {
	const dir = mkdtempSync(join(tmpdir(), 'cleed-test-'));
	cpSync(inject('d1Template'), dir, { recursive: true });
	const proxy = await getPlatformProxy<Env>({
		configPath: 'wrangler.jsonc',
		persist: { path: join(dir, 'v3') },
		remoteBindings: false
	});
	const env = {
		...proxy.env,
		APP_ENV: 'development',
		PUBLIC_ORIGIN: 'http://localhost:4173',
		EMAIL_MODE: 'dev_outbox',
		DATA_KEY: TEST_DATA_KEY,
		STUB_ORIGIN,
		GITHUB_CLIENT_ID: 'gh-id',
		GITHUB_CLIENT_SECRET: 'gh-secret',
		GOOGLE_CLIENT_ID: 'go-id',
		GOOGLE_CLIENT_SECRET: 'go-secret',
		DISCORD_CLIENT_ID: 'dc-id',
		DISCORD_CLIENT_SECRET: 'dc-secret',
		GITLAB_CLIENT_ID: 'gl-id',
		GITLAB_CLIENT_SECRET: 'gl-secret',
		TELEGRAM_BOT_TOKEN: '123:abc',
		TELEGRAM_BOT_USERNAME: 'cleed_test_bot',
		TELEGRAM_WEBHOOK_SECRET: 'tg-secret',
		TURNSTILE_SITE_KEY: '',
		TURNSTILE_SECRET_KEY: 'stub',
		VAPID_PRIVATE_KEY: '',
		VAPID_SUBJECT: 'https://cleed.qxmcu.workers.dev',
		JOBS_HMAC_KEY: 'jobs-secret',
		UPLOADS_ENABLED: 'false',
		TEEN_SIGNUP_ENABLED: 'true',
		RL_WRITE: okLimiter,
		RL_AUTH: okLimiter,
		RL_UPLOAD: okLimiter,
		RL_READ_IP: okLimiter,
		RL_WRITE_NEW: okLimiter,
		AI: { run: async () => ({ response: 'safe' }) },
		...overrides,
		waits: [] as Promise<unknown>[]
	} as unknown as TestEnv;
	return { env, dispose: () => proxy.dispose() };
}

export const waitUntilFor = (env: TestEnv) => (p: Promise<unknown>) => {
	env.waits.push(p);
};

export async function settle(env: TestEnv) {
	while (env.waits.length) await Promise.all(env.waits.splice(0));
}
