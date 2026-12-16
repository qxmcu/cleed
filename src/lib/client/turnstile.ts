// Fail-open Turnstile for a new account's first post. The widget loads in the background
// when the editor opens. If it hasn't loaded within 5 s (ad blockers block
// challenges.cloudflare.com), the post still goes through without a token: the server holds it
// for review and applies the stricter new-account limits. Never a hard error.
export type TurnstileConfig = { siteKey: string; script: string };
export type CheckState = 'loading' | 'ready' | 'blocked';

type Widget = {
	render(el: HTMLElement, opts: Record<string, unknown>): string;
	reset(id: string): void;
	remove(id: string): void;
};

declare global {
	interface Window {
		turnstile?: Widget;
	}
}

export const LOAD_TIMEOUT_MS = 5000;

export function startHumanCheck(
	cfg: TurnstileConfig,
	el: HTMLElement,
	onState: (s: CheckState) => void,
	timeoutMs = LOAD_TIMEOUT_MS
) {
	let token: string | null = null;
	let widget: string | null = null;
	let state: CheckState = 'loading';
	let waiters: ((t: string | null) => void)[] = [];
	const set = (s: CheckState) => {
		state = s;
		onState(s);
	};
	const flush = () => {
		for (const w of waiters.splice(0)) w(token);
	};
	const blocked = () => {
		if (state === 'ready') return;
		set('blocked');
		flush();
	};
	const timer = setTimeout(() => {
		if (!widget) blocked();
	}, timeoutMs);

	const render = () => {
		const ts = window.turnstile;
		if (!ts) return blocked();
		try {
			widget = ts.render(el, {
				sitekey: cfg.siteKey,
				appearance: 'interaction-only',
				theme: 'dark',
				callback: (t: string) => {
					token = t;
					set('ready');
					flush();
				},
				'expired-callback': () => {
					token = null;
				},
				'error-callback': () => {
					token = null;
					blocked();
				}
			});
		} catch {
			blocked();
		}
	};

	if (window.turnstile) render();
	else {
		const s = document.createElement('script');
		s.src = cfg.script;
		s.async = true;
		s.onload = render;
		s.onerror = blocked;
		document.head.appendChild(s);
	}

	return {
		/** Resolves with a token, or null once the check can't finish (blocked or still pending). */
		token(waitMs = timeoutMs): Promise<string | null> {
			if (token || state === 'blocked') return Promise.resolve(token);
			return new Promise((resolve) => {
				const t = setTimeout(() => {
					waiters = waiters.filter((w) => w !== done);
					resolve(token);
				}, waitMs);
				const done = (v: string | null) => {
					clearTimeout(t);
					resolve(v);
				};
				waiters.push(done);
			});
		},
		/** Tokens are single-use: get a fresh one after the server rejected a submit. */
		refresh() {
			token = null;
			if (widget && window.turnstile && state === 'ready') {
				state = 'loading';
				window.turnstile.reset(widget);
			}
		},
		destroy() {
			clearTimeout(timer);
			if (widget && window.turnstile) window.turnstile.remove(widget);
		}
	};
}
