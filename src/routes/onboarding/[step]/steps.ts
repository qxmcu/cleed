// Shared helpers for the onboarding steps.
import { goto, invalidateAll } from '$app/navigation';
import { api } from '#lib/client/api.ts';

export async function submitStep(step: number, body: Record<string, unknown>) {
	const res = await api<{ next: string; notifyPrompt?: boolean }>(`/onboarding/${step}`, { body });
	if (res.ok) {
		await goto(res.data.next, { invalidateAll: true });
		await invalidateAll();
	}
	return res;
}
