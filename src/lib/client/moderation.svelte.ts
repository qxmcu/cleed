// Moderation in the browser: one-tap decisions with a 10-second undo, and the Moderate sheet that
// the ⋯ menu opens on any post, comment or profile. An undoable decision is sent when its undo
// window ends (or right away, in the background, if the page closes first).
import { page } from '$app/state';
import { toast } from '#lib/components/toast.svelte.ts';
import { api } from './api.ts';

export const UNDO_MS = 10_000;

export type ModRequest = {
	path: string;
	body: Record<string, unknown>;
	/** Past tense, for the toast: "Post removed". */
	label: string;
	undoable: boolean;
};

type Pending = { request: ModRequest; timer: ReturnType<typeof setTimeout>; settle: () => void };
// Timer bookkeeping, not UI state.
// eslint-disable-next-line svelte/prefer-svelte-reactivity
const pending = new Set<Pending>();

async function send(request: ModRequest, keepalive = false) {
	return api(request.path, { body: request.body, keepalive });
}

/**
 * Runs a decision. Undoable ones wait 10 s behind an Undo toast; onundo puts the item back.
 * Resolves with the API result (or `undone`) so callers can refresh.
 */
export function runDecision(
	request: ModRequest,
	hooks: { onundo?: () => void; onfail?: (message: string) => void; ondone?: () => void } = {}
): void {
	if (!request.undoable) {
		void send(request).then((res) => {
			if (res.ok) {
				toast('success', request.label);
				hooks.ondone?.();
			} else {
				toast('error', res.message);
				hooks.onfail?.(res.message);
			}
		});
		return;
	}
	const entry: Pending = {
		request,
		timer: setTimeout(() => commit(entry), UNDO_MS),
		settle: () => undefined
	};
	pending.add(entry);
	toast(
		'undo',
		request.label,
		() => {
			clearTimeout(entry.timer);
			pending.delete(entry);
			hooks.onundo?.();
		},
		UNDO_MS
	);
	entry.settle = () => hooks.ondone?.();
	async function commit(e: Pending, keepalive = false) {
		if (!pending.delete(e)) return;
		const res = await send(e.request, keepalive);
		if (res.ok) e.settle();
		else {
			toast('error', res.message);
			hooks.onfail?.(res.message);
		}
	}
	if (typeof window !== 'undefined' && pending.size === 1)
		window.addEventListener('pagehide', flushOnClose, { once: true });
}

function flushOnClose() {
	for (const e of [...pending]) {
		clearTimeout(e.timer);
		pending.delete(e);
		void send(e.request, true);
	}
}

/** Sends every waiting decision now (before the queue reloads, for example). */
export async function flushDecisions() {
	const all = [...pending];
	pending.clear();
	await Promise.all(
		all.map(async (e) => {
			clearTimeout(e.timer);
			const res = await send(e.request);
			if (res.ok) e.settle();
			else toast('error', res.message);
		})
	);
}

export const modSheet = $state({ open: false, key: '' });

export function openModeration(key: string) {
	modSheet.key = key;
	modSheet.open = true;
}

type ShellUserLike = { isAdmin?: boolean; modOf?: { slug: string }[] } | null | undefined;

/** Admins moderate anything; community mods moderate content in their communities. */
export function canModerate(community?: string | null, user?: ShellUserLike): boolean {
	const me = user ?? (page.data.user as ShellUserLike);
	if (!me) return false;
	if (me.isAdmin) return true;
	return !!community && !!me.modOf?.some((c) => c.slug === community);
}
