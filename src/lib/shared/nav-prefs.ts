// Sidebar layout, remembered per device in two small first-party cookies (UI preferences,
// never sent anywhere else). Read on the server so the first paint already has the right width.
export const NAV_COOKIE = 'cleed_nav';
export const NAV_COMMUNITIES_COOKIE = 'cleed_nav_communities';

export type NavPrefs = { collapsed: boolean; expanded: boolean; communitiesClosed: boolean };

/** Browser only. */
export function saveNavPref(name: string, value: string): void {
	document.cookie = `${name}=${value}; Path=/; Max-Age=31536000; SameSite=Lax; Secure`;
}
