// Cleed's service worker does two things only (build-spec › Web Push): show a notification on
// `push`, and open or focus its URL on `notificationclick`. No offline caching, no fetch handler.
self.addEventListener('push', (event) => {
	let data;
	try {
		data = event.data ? event.data.json() : {};
	} catch {
		data = {};
	}
	const title = typeof data.title === 'string' ? data.title : 'cleed.';
	const url =
		typeof data.url === 'string' && data.url.startsWith('/') ? data.url : '/notifications';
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
	const url = new URL(event.notification.data?.url ?? '/notifications', self.location.origin);
	event.waitUntil(
		self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
			for (const c of list) {
				if (new URL(c.url).origin === url.origin && 'focus' in c) {
					return c.navigate(url.href).then((w) => (w ?? c).focus());
				}
			}
			return self.clients.openWindow(url.href);
		})
	);
});
