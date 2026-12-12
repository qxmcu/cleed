import { describe, expect, it } from 'vitest';
import { importable, passesBuilderCheck, qualifies, type Repo } from '#lib/server/builder.ts';

const NOW = Date.UTC(2026, 11, 12);
const repo = (r: Partial<Repo> = {}): Repo => ({
	name: 'weather-cli',
	description: null,
	url: 'https://github.com/a/weather-cli',
	language: 'Go',
	topics: [],
	fork: false,
	empty: false,
	isPublic: true,
	pushedAt: NOW - 30 * 86_400_000,
	...r
});

describe('Builder check (GitHub/GitLab)', () => {
	it('passes with a public, non-fork, non-empty repo pushed in the last 12 months', () => {
		expect(qualifies(repo(), NOW)).toBe(true);
		expect(qualifies(repo({ pushedAt: NOW - 364 * 86_400_000 }), NOW)).toBe(true);
	});
	it('fails for forks, empty repos, private repos and repos untouched for over a year', () => {
		expect(qualifies(repo({ fork: true }), NOW)).toBe(false);
		expect(qualifies(repo({ empty: true }), NOW)).toBe(false);
		expect(qualifies(repo({ isPublic: false }), NOW)).toBe(false);
		expect(qualifies(repo({ pushedAt: NOW - 366 * 86_400_000 }), NOW)).toBe(false);
	});
	it('needs only one qualifying repo', () => {
		expect(passesBuilderCheck([repo({ fork: true }), repo({ empty: true })], NOW)).toBe(false);
		expect(passesBuilderCheck([repo({ fork: true }), repo()], NOW)).toBe(true);
		expect(passesBuilderCheck([], NOW)).toBe(false);
	});
	it('offers public non-fork repos for import, empty or old ones included', () => {
		const list = importable([
			repo({ name: 'a' }),
			repo({ name: 'b', fork: true }),
			repo({ name: 'c', isPublic: false }),
			repo({ name: 'd', empty: true })
		]);
		expect(list.map((r) => r.name)).toEqual(['a', 'd']);
	});
});
