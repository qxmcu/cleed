import { describe, expect, it } from 'vitest';
import { ulid, ulidTime } from './ulid.ts';

describe('ulid', () => {
	it('is 26 Crockford base32 characters', () => {
		expect(ulid()).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
	});
	it('round-trips the timestamp', () => {
		const t = Date.UTC(2027, 2, 29, 4, 30);
		expect(ulidTime(ulid(t))).toBe(t);
	});
	it('sorts by time', () => {
		const a = ulid(1_000);
		const b = ulid(2_000);
		expect(a < b).toBe(true);
	});
	it('rejects out-of-range times', () => {
		expect(() => ulid(-1)).toThrow(RangeError);
		expect(() => ulid(2 ** 48)).toThrow(RangeError);
	});
});
