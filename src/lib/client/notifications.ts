// Bell and /notifications actions. The server owns the state; these only call it.
import { invalidateAll } from '$app/navigation';
import { api } from './api.ts';
import { toast } from '#lib/components/toast.svelte.ts';

export async function markRead(ids: string[] | 'all') {
	const res = await api('/notifications/read', { body: ids === 'all' ? { all: true } : { ids } });
	if (!res.ok) toast('error', res.message);
	else await invalidateAll(); // refreshes the bell count in the shell
	return res.ok;
}

export async function turnOffBell(type: string) {
	const res = await api('/me/notify-settings', {
		method: 'PUT',
		body: { notify: { [type]: { bell: false } } }
	});
	if (res.ok) toast('success', 'Turned off in the bell. Change it in Settings › Notifications.');
	else toast('error', res.message);
	return res.ok;
}
