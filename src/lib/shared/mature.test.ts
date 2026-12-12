import { describe, expect, it } from 'vitest';
import { canRevealMasked, matureMode } from './mature.ts';

describe('matureMode', () => {
	it('hides Mature from signed-out visitors', () => {
		expect(matureMode({ signedIn: false })).toBe('hidden');
	});
	it('hides Mature from under-18s even if the flag is somehow set', () => {
		expect(matureMode({ signedIn: true, ageBand: '14-17', showMature: true })).toBe('hidden');
	});
	it('hides Mature from adults by default', () => {
		expect(matureMode({ signedIn: true, ageBand: '18+', showMature: false })).toBe('hidden');
	});
	it('blurs Mature for adults who opted in', () => {
		expect(matureMode({ signedIn: true, ageBand: '18+', showMature: true })).toBe('blurred');
	});
});

describe('canRevealMasked', () => {
	it('only adults with masking off can reveal', () => {
		expect(canRevealMasked({ signedIn: false })).toBe(false);
		expect(
			canRevealMasked({ signedIn: true, ageBand: '14-17', showMature: false, maskSwears: false })
		).toBe(false);
		expect(
			canRevealMasked({ signedIn: true, ageBand: '18+', showMature: false, maskSwears: true })
		).toBe(false);
		expect(
			canRevealMasked({ signedIn: true, ageBand: '18+', showMature: false, maskSwears: false })
		).toBe(true);
	});
});
