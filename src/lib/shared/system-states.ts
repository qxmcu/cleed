// System pages (spec: System pages and global states): a spot illustration, one plain
// sentence and one way forward. Never raw errors or stack traces.
import type { IllustrationName } from '#lib/components/Illustration.svelte';

export type SystemAction =
	| { kind: 'link'; label: string; href: string; primary?: boolean }
	| { kind: 'back'; label: string }
	| { kind: 'retry'; label: string; primary?: boolean };

export type SystemState = {
	key: string;
	title: string;
	text: string;
	illustration: IllustrationName;
	actions: SystemAction[];
	countdown?: number;
	errorId?: string;
};

type Input = {
	status: number;
	code?: string;
	errorId?: string;
	retryAfter?: number;
	until?: number;
	path: string;
	teen?: boolean;
};

const SIGNIN = (path: string) =>
	path.startsWith('/') && !path.startsWith('//')
		? `/signin?next=${encodeURIComponent(path)}`
		: '/signin';

/** Maintenance end time in IST, e.g. "14 Dec, 18:00 IST". */
export function istTime(ms: number): string {
	return (
		new Intl.DateTimeFormat('en-IN', {
			timeZone: 'Asia/Kolkata',
			day: 'numeric',
			month: 'short',
			hour: '2-digit',
			minute: '2-digit',
			hour12: false
		}).format(ms) + ' IST'
	);
}

export function systemState(i: Input): SystemState {
	if (i.code === 'daily_limit') {
		return {
			key: 'daily_limit',
			title: 'Reading still works',
			text: 'Cleed has hit today’s free limits. Reading still works; posting resumes at 05:30 IST.',
			illustration: 'rate-limited',
			actions: [{ kind: 'link', label: 'Keep reading', href: '/', primary: true }]
		};
	}
	if (i.code === 'maintenance') {
		return {
			key: 'maintenance',
			title: 'Back soon',
			text: i.until
				? `Cleed is down for planned work until ${istTime(i.until)}.`
				: 'Cleed is down for planned work.',
			illustration: 'server-error',
			actions: [{ kind: 'link', label: 'Status page', href: '/status', primary: true }]
		};
	}
	switch (i.status) {
		case 404:
			return {
				key: '404',
				title: 'Not found',
				text: 'This page wandered off.',
				illustration: 'not-found',
				actions: [
					{ kind: 'link', label: 'Home', href: '/', primary: true },
					{ kind: 'link', label: 'Search', href: '/search' }
				]
			};
		case 403:
			return {
				key: '403',
				title: 'No access',
				text: i.teen
					? 'This post isn’t available on your account.'
					: 'You don’t have access to this.',
				illustration: 'glass-box',
				actions: [{ kind: 'back', label: 'Back' }]
			};
		case 401:
			return {
				key: '401',
				title: 'Signed out',
				text: 'Sign in to see this.',
				illustration: 'welcome',
				actions: [{ kind: 'link', label: 'Sign in', href: SIGNIN(i.path), primary: true }]
			};
		case 429: {
			const s = Math.max(1, Math.round(i.retryAfter ?? 30));
			return {
				key: '429',
				title: 'Slow down',
				text: `You’re going a bit fast. Try again in ${s} seconds.`,
				illustration: 'rate-limited',
				actions: [{ kind: 'retry', label: 'Try again' }],
				countdown: s
			};
		}
		default:
			return {
				key: '500',
				title: 'Something broke',
				text: 'Something broke on our side. It’s been logged.',
				illustration: 'server-error',
				actions: [
					{ kind: 'retry', label: 'Retry', primary: true },
					{ kind: 'link', label: 'Status page', href: '/status' }
				],
				errorId: i.errorId
			};
	}
}
