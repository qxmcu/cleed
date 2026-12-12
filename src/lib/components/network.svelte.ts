// Online/offline state for the offline bar and for buttons that need the network.
export const network = $state({ online: true });

if (typeof window !== 'undefined') queueMicrotask(() => watchNetwork());

let started = false;
export function watchNetwork() {
	if (started || typeof window === 'undefined') return;
	started = true;
	network.online = navigator.onLine;
	window.addEventListener('online', () => (network.online = true));
	window.addEventListener('offline', () => (network.online = false));
}
