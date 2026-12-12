// Vitest global setup: one migrated local D1 (Miniflare) used as a template that each API test
// file copies, plus the outside-services stub on port 4181.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TestProject } from 'vitest/node';
import { startStub } from '../stub/server.ts';

export const STUB_PORT = 4181;

export default async function setup(project: TestProject) {
	const dir = mkdtempSync(join(tmpdir(), 'cleed-d1-'));
	execFileSync(
		'pnpm',
		['exec', 'wrangler', 'd1', 'migrations', 'apply', 'cleed-db', '--local', '--persist-to', dir],
		{ stdio: 'ignore', env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' } }
	);
	project.provide('d1Template', dir);
	const server = await startStub(STUB_PORT);
	return async () => {
		server.close();
		rmSync(dir, { recursive: true, force: true });
	};
}

declare module 'vitest' {
	export interface ProvidedContext {
		d1Template: string;
	}
}
