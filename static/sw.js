// Cleed's service worker does two things only (build-spec › Web Push): show a notification on
// `push`, and open or focus its URL on `notificationclick`. No offline caching, no fetch handler.
// Take control of open tabs at once, so the tab that just turned push on can be navigated.
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('push', (event) => {
	let data;
	try {
		data = event.data ? event.data.json() : {};
	} catch {
		data = {};
	}
	const title = typeof data.title === 'string' ? data.title : 'cleed.';
	const url =
		typeof data.url === 'string' && /^\/(?![/\\])/.test(data.url) ? data.url : '/notifications';
	event.waitUntil(
		self.registration.showNotification(title, {
			body: typeof data.body === 'string' ? data.body : '',
			icon: '/icon-192.png',
			tag: typeof data.tag === 'string' ? data.tag : undefined,
			data: { url }
		})
	);
});

self.addEventListener('notificationclick', (event) => {
	event.notification.close();
	let url = new URL(event.notification.data?.url ?? '/notifications', self.location.origin);
	if (url.origin !== self.location.origin) url = new URL('/notifications', self.location.origin);
	const open = () => self.clients.openWindow(url.href);
	event.waitUntil(
		self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
			const tab = list.find((c) => new URL(c.url).origin === url.origin && 'focus' in c);
			if (!tab) return open();
			// navigate() fails for a tab this worker doesn't control yet: open a new one instead.
			return tab
				.navigate(url.href)
				.then((w) => (w ?? tab).focus())
				.catch(open);
		})
	);
});

// The browser can replace a subscription (key rotation, expiry). Subscribe again with the same
// options; the next page load sends the new endpoint to Cleed (syncPush in client/push.ts).
self.addEventListener('pushsubscriptionchange', (event) => {
	const options = event.oldSubscription?.options;
	if (!options) return;
	event.waitUntil(
		self.registration.pushManager
			.subscribe({ userVisibleOnly: true, applicationServerKey: options.applicationServerKey })
			.catch(() => undefined)
	);
});
