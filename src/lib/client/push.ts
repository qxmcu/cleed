// Web Push in the browser (build-spec › Web Push, steps 3–4 and 8). Permission is asked only
// after a member taps "Turn on" in Cleed's own explainer sheet, never on page load.
import { api } from './api.ts';

export type PushSupport = 'ok' | 'ios_home_screen' | 'unsupported';

export function pushSupport(): PushSupport {
	if (typeof window === 'undefined') return 'unsupported';
	const ios = /iPad|iPhone|iPod/.test(navigator.userAgent);
	const standalone =
		window.matchMedia?.('(display-mode: standalone)').matches ||
		(navigator as Navigator & { standalone?: boolean }).standalone === true;
	const capable =
		'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
	if (ios && !standalone) return 'ios_home_screen';
	return capable ? 'ok' : 'unsupported';
}

function keyBytes(b64url: string): Uint8Array<ArrayBuffer> {
	const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
	const raw = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
	const out = new Uint8Array(new ArrayBuffer(raw.length));
	for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
	return out;
}

export type EnableResult =
	{ ok: true } | { ok: false; reason: 'denied' | 'dismissed' | 'error'; message?: string };

/** Browser prompt → subscribe → POST /api/push/subscribe → test notification. */
export async function enablePush(): Promise<EnableResult> {
	const permission = await Notification.requestPermission();
	if (permission === 'denied') return { ok: false, reason: 'denied' };
	if (permission !== 'granted') return { ok: false, reason: 'dismissed' };

	const settings = await api<{ vapidPublicKey: string }>('/me/notify-settings');
	if (!settings.ok) return { ok: false, reason: 'error', message: settings.message };
	try {
		const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
		await navigator.serviceWorker.ready;
		const sub =
			(await reg.pushManager.getSubscription()) ??
			(await reg.pushManager.subscribe({
				userVisibleOnly: true,
				applicationServerKey: keyBytes(settings.data.vapidPublicKey)
			}));
		const res = await api('/push/subscribe', { body: sub.toJSON() });
		if (!res.ok) return { ok: false, reason: 'error', message: res.message };
		const test = await api('/push/test', { body: {} });
		if (!test.ok) return { ok: false, reason: 'error', message: test.message };
		return { ok: true };
	} catch (e) {
		return { ok: false, reason: 'error', message: e instanceof Error ? e.message : undefined };
	}
}
