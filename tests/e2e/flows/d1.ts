// Reads the local D1 database the preview server uses (wrangler --local).
import { execFileSync } from 'node:child_process';

export function sql<T = Record<string, unknown>>(command: string): T[] {
	const out = execFileSync(
		'pnpm',
		['exec', 'wrangler', 'd1', 'execute', 'cleed-db', '--local', '--json', '--command', command],
		{ encoding: 'utf8' }
	);
	return (JSON.parse(out) as { results: T[] }[])[0]!.results;
}
