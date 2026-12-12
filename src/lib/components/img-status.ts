// Tracks the load state of the <img data-track> inside a wrapper, without onload/onerror or
// use: on the <img> itself (Svelte server-renders both as `onload="this.__e=event"`, which the
// nonce CSP blocks). load/error don't bubble but do reach a capturing listener on an ancestor.
// Also covers images that finished before hydration. Pass a changing key (the src) so a
// replaced image is checked again.
type Status = 'loaded' | 'failed';
type Params = { key: string | null | undefined; onchange: (s: Status) => void };

export function imgStatus(container: HTMLElement, params: Params) {
	let p = params;
	const tracked = () => container.querySelector<HTMLImageElement>('img[data-track]');
	const check = () => {
		const img = tracked();
		if (img?.complete) p.onchange(img.naturalWidth > 0 ? 'loaded' : 'failed');
	};
	const onLoad = (e: Event) => {
		if (e.target === tracked()) p.onchange('loaded');
	};
	const onError = (e: Event) => {
		if (e.target === tracked()) p.onchange('failed');
	};
	container.addEventListener('load', onLoad, true);
	container.addEventListener('error', onError, true);
	check();
	return {
		update(next: Params) {
			const changed = next.key !== p.key;
			p = next;
			if (changed) queueMicrotask(check);
		},
		destroy() {
			container.removeEventListener('load', onLoad, true);
			container.removeEventListener('error', onError, true);
		}
	};
}
