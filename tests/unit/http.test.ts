import { describe, expect, it } from 'vitest';
import { parseCookies, safeNext } from '../../src/lib/server/http.ts';

describe('safeNext (bug hunt #10)', () => {
	it.each(['/.//evil.com', '/a/..//evil.com', '/%2e//evil.com', '/./\\evil.com', '//evil.com'])(
		'refuses %s, which a browser resolves off-site',
		(next) => expect(safeNext(next)).toBe('/')
	);
	it('keeps ordinary paths with query and hash', () => {
		expect(safeNext('/search?q=linux#top')).toBe('/search?q=linux#top');
		expect(safeNext('/p/abc/hello')).toBe('/p/abc/hello');
	});
});

describe('parseCookies (bug hunt #11)', () => {
	it('keeps a malformed %-sequence raw instead of throwing', () => {
		expect(parseCookies('x=%E0%A4%A; __Host-cleed_session=abc')).toEqual({
			x: '%E0%A4%A',
			'__Host-cleed_session': 'abc'
		});
	});
});
