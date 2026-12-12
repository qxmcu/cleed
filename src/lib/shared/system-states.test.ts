import { describe, expect, it } from 'vitest';
import { istTime, systemState } from './system-states.ts';

describe('systemState', () => {
	it('404 offers Home and Search', () => {
		const s = systemState({ status: 404, path: '/x' });
		expect(s.text).toBe('This page wandered off.');
		expect(s.actions.map((a) => a.label)).toEqual(['Home', 'Search']);
		expect(s.illustration).toBe('not-found');
	});
	it('401 signs in and returns to the same page', () => {
		const s = systemState({ status: 401, path: '/notifications' });
		expect(s.actions[0]).toMatchObject({ href: '/signin?next=%2Fnotifications' });
	});
	it('401 never builds an off-site next', () => {
		const s = systemState({ status: 401, path: '//evil.example' });
		expect(s.actions[0]).toMatchObject({ href: '/signin' });
	});
	it('403 uses the account wording for teens', () => {
		expect(systemState({ status: 403, path: '/', teen: true }).text).toBe(
			'This post isn’t available on your account.'
		);
		expect(systemState({ status: 403, path: '/' }).text).toBe('You don’t have access to this.');
	});
	it('429 counts down from Retry-After (default 30)', () => {
		expect(systemState({ status: 429, path: '/' }).countdown).toBe(30);
		expect(systemState({ status: 429, path: '/', retryAfter: 12 }).text).toContain('12 seconds');
	});
	it('500 shows the error id and never the error itself', () => {
		const s = systemState({ status: 500, path: '/', errorId: '01ABC' });
		expect(s.errorId).toBe('01ABC');
		expect(s.text).toBe('Something broke on our side. It’s been logged.');
	});
	it('daily limit and maintenance follow the code', () => {
		expect(systemState({ status: 503, code: 'daily_limit', path: '/' }).text).toContain(
			'05:30 IST'
		);
		const m = systemState({
			status: 503,
			code: 'maintenance',
			path: '/',
			until: Date.UTC(2026, 11, 14, 12, 30)
		});
		expect(m.text).toContain('14 Dec');
		expect(m.text).toContain('18:00 IST');
	});
});

describe('istTime', () => {
	it('formats in IST', () => {
		expect(istTime(Date.UTC(2026, 11, 14, 12, 30))).toMatch(/14 Dec.*18:00 IST/);
	});
});
