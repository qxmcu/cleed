// Cleed has a single dark theme. The theme value still travels in API payloads and is still
// stored per account, so older clients and saved preferences keep working; the site always
// renders Dark.
export const THEMES = ['dark', 'paper', 'system'] as const;
export type Theme = (typeof THEMES)[number];
export const DEFAULT_THEME: Theme = 'dark';
