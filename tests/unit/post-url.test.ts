import { describe, expect, it } from 'vitest';
import { postUrl } from '../../src/lib/server/content/posts.ts';

describe('postUrl', () => {
	it('uses /b for builds and /p for everything else', () => {
		expect(postUrl({ id: 'A1', slug: 'my-app', type: 'build' })).toBe('/b/A1/my-app');
		expect(postUrl({ id: 'A1', slug: 'hello', type: 'devlog' })).toBe('/p/A1/hello');
	});

	it('leaves out an empty slug instead of ending with a slash', () => {
		expect(postUrl({ id: 'A1', slug: '', type: 'post' })).toBe('/p/A1');
		expect(postUrl({ id: 'A1', slug: '', type: 'build' })).toBe('/b/A1');
	});
});
