// Settings › Connections: Telegram and Discord state from the notify-settings payload.
import type { NotifySettings } from '../notifications/+page.server.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ fetch }) => {
	const res = await fetch('/api/me/notify-settings');
	const s = res.ok ? ((await res.json()) as NotifySettings) : null;
	return { connected: s ? { telegram: s.telegram, discord: s.discord } : null };
};
