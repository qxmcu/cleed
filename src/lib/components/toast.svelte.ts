// Toast queue. Success/error/info auto-hide after 4 s; undo toasts stay 8 s (spec).
export type ToastKind = 'success' | 'error' | 'info' | 'undo';
export type Toast = { id: number; kind: ToastKind; message: string; onundo?: () => void };

export const TOAST_MS = { success: 4000, error: 4000, info: 4000, undo: 8000 } as const;

let nextId = 1;
export const toasts = $state<Toast[]>([]);
// Timer handles are bookkeeping, not UI state.
// eslint-disable-next-line svelte/prefer-svelte-reactivity
const timers = new Map<number, ReturnType<typeof setTimeout>>();

export function dismiss(id: number) {
	const i = toasts.findIndex((t) => t.id === id);
	if (i !== -1) toasts.splice(i, 1);
	clearTimeout(timers.get(id));
	timers.delete(id);
}

export function toast(
	kind: ToastKind,
	message: string,
	onundo?: () => void,
	ms: number = TOAST_MS[kind]
): number {
	const id = nextId++;
	toasts.push({ id, kind, message, onundo });
	if (toasts.length > 3) {
		const first = toasts[0];
		if (first) dismiss(first.id);
	}
	timers.set(
		id,
		setTimeout(() => dismiss(id), ms)
	);
	return id;
}
