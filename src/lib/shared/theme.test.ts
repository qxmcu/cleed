import { describe, expect, it } from 'vitest';
import { DEFAULT_THEME, parseTheme, themeCookie } from './theme.ts';

describe('theme', () => {
	it('defaults to Dark', () => {
		expect(DEFAULT_THEME).toBe('dark');
		expect(parseTheme(undefined)).toBe('dark');
	});
	it('accepts the three choices', () => {
		expect(parseTheme('paper')).toBe('paper');
		expect(parseTheme('system')).toBe('system');
		expect(parseTheme('dark')).toBe('dark');
	});
	it('ignores anything else (no injection into the html attribute)', () => {
		expect(parseTheme('"><script>')).toBe('dark');
		expect(parseTheme('light')).toBe('dark');
	});
	it('remembers the choice for a year on this device', () => {
		expect(themeCookie('paper')).toBe(
			'cleed_theme=paper; Path=/; Max-Age=31536000; SameSite=Lax; Secure'
		);
	});
});
