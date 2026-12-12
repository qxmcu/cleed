// Settings › Notifications and Settings › Connections share the notify-settings payload.
import type { PageServerLoad } from './$types';

export type NotifySettings = {
	events: { type: string; label: string; channels: Record<string, boolean> }[];
	quietHours: { enabled: boolean; start: string; end: string };
	bundlePush: boolean;
	devices: { id: string; label: string; createdAt: number; lastOk: number | null }[];
	telegram: boolean;
	discord: boolean;
};

export const load: PageServerLoad = async ({ fetch }) => {
	const res = await fetch('/api/me/notify-settings');
	return { settings: res.ok ? ((await res.json()) as NotifySettings) : null };
};
