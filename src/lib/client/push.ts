// Web Push in the browser (build-spec › Web Push, steps 3–4 and 8). Permission is asked only
// after a member taps "Turn on" in Cleed's own explainer sheet, never on page load.
// Every failure carries a short code (PUSH-…) that the UI shows, so a report like "PUSH-SUB-ABORT"
// says which step failed on which device.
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

export function keyBytes(b64url: string): Uint8Array<ArrayBuffer> {
	const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
	const raw = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
	const out = new Uint8Array(new ArrayBuffer(raw.length));
	for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
	return out;
}

export type EnableResult =
	| { ok: true }
	| { ok: false; reason: 'denied' | 'dismissed' | 'error'; code: string; message?: string };

/** Short, readable names for the DOMExceptions browsers throw from PushManager.subscribe. */
function exceptionCode(e: unknown) {
	const name = e instanceof Error ? e.name : '';
	const short: Record<string, string> = {
		AbortError: 'ABORT',
		NotAllowedError: 'DENIED',
		InvalidStateError: 'STATE',
		InvalidAccessError: 'KEY',
		NotSupportedError: 'UNSUPPORTED',
		TimeoutError: 'TIMEOUT'
	};
	return short[name] ?? 'UNKNOWN';
}

const MESSAGES: Record<string, string> = {
	'PUSH-CONFIG': 'Push notifications aren’t set up on Cleed yet. Telegram works in the meantime.',
	'PUSH-SW':
		'This browser couldn’t start Cleed’s notification helper. Reload the page and try again.',
	'PUSH-SUB-ABORT':
		'The browser’s push service didn’t answer. Check that Google Play services are up to date, then try again.',
	'PUSH-SUB-DENIED': 'Notifications are blocked for Cleed in this browser’s site settings.',
	'PUSH-SEND': 'The push service refused the test notification. Try again in a minute.',
	'PUSH-NET': 'You’re offline. Try again when you’re back.'
};

function fail(code: string, message?: string): EnableResult {
	return {
		ok: false,
		reason: 'error',
		code,
		message: message ?? MESSAGES[code] ?? 'Something went wrong. Try again in a minute.'
	};
}

function sameKey(sub: PushSubscription, key: Uint8Array) {
	const current = sub.options?.applicationServerKey;
	if (!current) return true; // older browsers don't expose it; the server test catches a mismatch
	const bytes = new Uint8Array(current);
	return bytes.length === key.length && bytes.every((b, i) => b === key[i]);
}

async function subscribe(reg: ServiceWorkerRegistration, key: Uint8Array<ArrayBuffer>) {
	const existing = await reg.pushManager.getSubscription();
	// A subscription made with an older server key can't receive pushes: replace it.
	if (existing && sameKey(existing, key)) return existing;
	if (existing) await existing.unsubscribe().catch(() => undefined);
	return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
}

/** Browser prompt → subscribe → POST /api/push/subscribe → test notification on this device. */
export async function enablePush(): Promise<EnableResult> {
	const permission = await Notification.requestPermission();
	if (permission === 'denied') return { ok: false, reason: 'denied', code: 'PUSH-DENIED' };
	if (permission !== 'granted') return { ok: false, reason: 'dismissed', code: 'PUSH-DISMISSED' };

	const settings = await api<{ vapidPublicKey: string | null }>('/me/notify-settings');
	if (!settings.ok) return fail(settings.status ? `PUSH-SETTINGS-${settings.status}` : 'PUSH-NET');
	if (!settings.data.vapidPublicKey) return fail('PUSH-CONFIG');
	const key = keyBytes(settings.data.vapidPublicKey);

	let reg: ServiceWorkerRegistration;
	try {
		await navigator.serviceWorker.register('/sw.js', { scope: '/' });
		reg = await navigator.serviceWorker.ready;
	} catch {
		return fail('PUSH-SW');
	}

	for (let attempt = 0; attempt < 2; attempt++) {
		let sub: PushSubscription;
		try {
			sub = await subscribe(reg, key);
		} catch (e) {
			return fail('PUSH-SUB-' + exceptionCode(e));
		}
		const saved = await api('/push/subscribe', { body: sub.toJSON() });
		if (!saved.ok) {
			if (saved.code === 'push_not_configured') return fail('PUSH-CONFIG');
			return saved.status ? fail(`PUSH-SAVE-${saved.status}`, saved.message) : fail('PUSH-NET');
		}
		const test = await api('/push/test', { body: { endpoint: sub.endpoint } });
		if (test.ok) {
			remember(sub.endpoint);
			return { ok: true };
		}
		// The server dropped a subscription the push service no longer accepts: subscribe again once.
		if (test.code === 'push_resubscribe' && attempt === 0) {
			await sub.unsubscribe().catch(() => undefined);
			continue;
		}
		if (test.code === 'push_not_configured') return fail('PUSH-CONFIG');
		return test.status ? fail(`PUSH-SEND-${test.status}`, test.message) : fail('PUSH-NET');
	}
	return fail('PUSH-SEND');
}

const SAVED_ENDPOINT = 'cleed-push-endpoint';
function remember(endpoint: string) {
	try {
		localStorage.setItem(SAVED_ENDPOINT, endpoint);
	} catch {
		// Private mode: the next sync just sends it again.
	}
}

/**
 * After the browser rotated this device's subscription (the service worker subscribes again on
 * `pushsubscriptionchange`), send the new endpoint to Cleed. Runs once per page load for
 * signed-in members who allowed notifications; it does nothing when the endpoint is unchanged.
 */
export async function syncPush(): Promise<void> {
	if (pushSupport() !== 'ok' || Notification.permission !== 'granted') return;
	const reg = await navigator.serviceWorker.getRegistration('/').catch(() => undefined);
	const sub = await reg?.pushManager.getSubscription().catch(() => null);
	if (!sub) return;
	let saved: string | null;
	try {
		saved = localStorage.getItem(SAVED_ENDPOINT);
	} catch {
		return;
	}
	if (saved === sub.endpoint) return;
	// First run on this device since this check existed: note the endpoint, send nothing (the
	// member may have removed this device in Settings on purpose).
	if (saved === null) return remember(sub.endpoint);
	const res = await api('/push/subscribe', { body: sub.toJSON() });
	if (res.ok) remember(sub.endpoint);
}
