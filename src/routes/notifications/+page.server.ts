// /notifications (build-spec › Notifications): tabs, grouped items, 30 days kept.
import { redirect } from '@sveltejs/kit';
import { NOTIFICATION_TABS, SETTINGS_EVENTS } from '#lib/server/notify/events.ts';
import type { NotificationItem } from '#lib/shared/view-types.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url, fetch }) => {
	if (!locals.me) redirect(303, '/signin?next=/notifications');
	const t = url.searchParams.get('tab') ?? 'all';
	const tab = (NOTIFICATION_TABS as readonly string[]).includes(t) ? t : 'all';
	const res = await fetch(`/api/notifications?tab=${tab}`);
	const body = res.ok
		? ((await res.json()) as { items: NotificationItem[]; nextCursor: string | null })
		: null;
	return {
		tab,
		items: body?.items ?? [],
		nextCursor: body?.nextCursor ?? null,
		loadError: !body,
		// Types a member can switch off for the bell from an item's menu.
		bellSettable: SETTINGS_EVENTS.filter((e) => e.channels.includes('bell')).map((e) => e.type)
	};
};
