import { describe, expect, it } from 'vitest';
import { DEFAULT_THEME, THEMES } from './theme.ts';

describe('theme', () => {
	it('is always Dark', () => {
		expect(DEFAULT_THEME).toBe('dark');
	});
	it('still accepts the saved values the API has always taken', () => {
		expect(THEMES).toEqual(['dark', 'paper', 'system']);
	});
});
