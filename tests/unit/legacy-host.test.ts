import { describe, expect, it } from 'vitest';
import { legacyRedirect } from '#lib/server/legacy-host.ts';

const ORIGIN = 'https://cleed.fyi';
const at = (path: string) => new URL(`https://cleed.qxmcu.workers.dev${path}`);

describe('legacy workers.dev address', () => {
	it('sends page loads to the same path on cleed.fyi with a 301', () => {
		const res = legacyRedirect(at('/p/abc/slug?x=1'), 'GET', ORIGIN)!;
		expect(res.status).toBe(301);
		expect(res.headers.get('location')).toBe('https://cleed.fyi/p/abc/slug?x=1');
	});

	it('keeps the method for writes (308)', () => {
		expect(legacyRedirect(at('/api/posts'), 'POST', ORIGIN)!.status).toBe(308);
	});

	it('leaves /api/health on the old address', () => {
		expect(legacyRedirect(at('/api/health'), 'GET', ORIGIN)).toBeNull();
	});

	it('leaves cleed.fyi and local hosts alone', () => {
		expect(legacyRedirect(new URL('https://cleed.fyi/about'), 'GET', ORIGIN)).toBeNull();
		expect(legacyRedirect(new URL('http://localhost:4173/about'), 'GET', ORIGIN)).toBeNull();
	});

	it('does nothing while PUBLIC_ORIGIN still points at the old address', () => {
		expect(legacyRedirect(at('/about'), 'GET', 'https://cleed.qxmcu.workers.dev')).toBeNull();
	});
});
