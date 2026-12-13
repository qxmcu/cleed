import { describe, expect, it } from 'vitest';
import { gifsOnTap } from '#lib/server/auth/session.ts';

describe('Show GIFs only after a tap', () => {
	it('is on by default for under-18s and off for adults and signed-out visitors', () => {
		expect(gifsOnTap({ ageBand: '14-17', prefs: {} })).toBe(true);
		expect(gifsOnTap({ ageBand: '18+', prefs: {} })).toBe(false);
		expect(gifsOnTap(null)).toBe(false);
	});

	it('follows the member’s own choice either way', () => {
		expect(gifsOnTap({ ageBand: '14-17', prefs: { gifsOnTap: false } })).toBe(false);
		expect(gifsOnTap({ ageBand: '18+', prefs: { gifsOnTap: true } })).toBe(true);
	});
});
