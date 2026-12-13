// Theme choice: Dark (members' default), Paper, or System (signed-out visitors' default, with no
// switch shown). Saved per device in a cookie so the server renders the right theme with no
// flash and no inline script, and per account through PATCH /api/me/prefs.
export const THEMES = ['dark', 'paper', 'system'] as const;
export type Theme = (typeof THEMES)[number];
export const THEME_COOKIE = 'cleed_theme';
export const DEFAULT_THEME: Theme = 'dark';

export function parseTheme(value: string | null | undefined): Theme {
	return (THEMES as readonly string[]).includes(value ?? '') ? (value as Theme) : DEFAULT_THEME;
}

export function themeCookie(theme: Theme): string {
	return `${THEME_COOKIE}=${theme}; Path=/; Max-Age=31536000; SameSite=Lax; Secure`;
}

/** Browser only: apply immediately and remember on this device. */
export function applyTheme(theme: Theme): void {
	document.documentElement.dataset.theme = theme;
	document.cookie = themeCookie(theme);
}
