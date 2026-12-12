import { describe, expect, it } from 'vitest';
import { badgeCount, countdown, formatCount, relativeTime } from './format.ts';

const NOW = Date.UTC(2026, 11, 12, 6, 30); // 12 Dec 2026, 12:00 IST

describe('relativeTime', () => {
	it('uses short units under 7 days', () => {
		expect(relativeTime(NOW - 10_000, NOW)).toBe('now');
		expect(relativeTime(NOW - 5 * 60_000, NOW)).toBe('5m');
		expect(relativeTime(NOW - 3 * 3_600_000, NOW)).toBe('3h');
		expect(relativeTime(NOW - 2 * 86_400_000, NOW)).toBe('2d');
		expect(relativeTime(NOW - 6.9 * 86_400_000, NOW)).toBe('6d');
	});
	it('switches to dates at 7 days, with the year only when it differs', () => {
		expect(relativeTime(Date.UTC(2026, 2, 12, 6), NOW)).toBe('12 Mar');
		expect(relativeTime(Date.UTC(2025, 2, 12, 6), NOW)).toBe('12 Mar 2025');
	});
	it('uses the IST calendar date', () => {
		// 30 Nov 20:00 UTC is 1 Dec 01:30 IST
		expect(relativeTime(Date.UTC(2026, 10, 30, 20), NOW)).toBe('1 Dec');
	});
	it('never shows negative times for clock skew', () => {
		expect(relativeTime(NOW + 60_000, NOW)).toBe('now');
	});
});

describe('counts', () => {
	it('uses Indian grouping', () => {
		expect(formatCount(100000)).toBe('1,00,000');
		expect(formatCount(1234)).toBe('1,234');
	});
	it('caps badge counts at 9+', () => {
		expect(badgeCount(9)).toBe('9');
		expect(badgeCount(10)).toBe('9+');
	});
	it('formats countdowns', () => {
		expect(countdown(30)).toBe('0:30');
		expect(countdown(1799)).toBe('29:59');
		expect(countdown(3723)).toBe('1:02:03');
		expect(countdown(-5)).toBe('0:00');
	});
});
