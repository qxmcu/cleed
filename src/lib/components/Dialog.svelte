<!--
  Dialog / bottom sheet on native <dialog> (focus trapped, Escape closes, focus returns to the
  trigger). Variants: info, confirm, danger confirm, form. States: open, submitting, error.
  Below 768 px it docks to the bottom as a sheet.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { X } from '@lucide/svelte';
	import Button from './Button.svelte';

	type Props = {
		open?: boolean;
		title: string;
		variant?: 'info' | 'confirm' | 'danger' | 'form';
		confirmLabel?: string;
		cancelLabel?: string;
		submitting?: boolean;
		error?: string | null;
		size?: 'sm' | 'md' | 'lg';
		children: Snippet;
		onconfirm?: () => void;
		onclose?: () => void;
	};
	const uid = $props.id();
	let {
		open = $bindable(false),
		title,
		variant = 'info',
		confirmLabel = 'Done',
		cancelLabel = 'Cancel',
		submitting = false,
		error = null,
		size = 'md',
		children,
		onconfirm,
		onclose
	}: Props = $props();

	let el = $state<HTMLDialogElement>();
	let returnTo: Element | null = null;
	const id = `dlg-${uid}`;

	$effect(() => {
		if (!el) return;
		if (open && !el.open) {
			returnTo = document.activeElement;
			el.showModal();
		} else if (!open && el.open) {
			el.close();
		}
	});

	function close() {
		if (submitting) return;
		open = false;
		onclose?.();
		if (returnTo instanceof HTMLElement) returnTo.focus();
	}
</script>

<dialog
	bind:this={el}
	class="dialog {size}"
	aria-labelledby="{id}-title"
	aria-busy={submitting || undefined}
	oncancel={(e) => {
		e.preventDefault();
		close();
	}}
	onclick={(e) => {
		if (e.target === el) close();
	}}
>
	<div class="inner">
		<header>
			<h2 id="{id}-title">{title}</h2>
			<button type="button" class="close" aria-label="Close" onclick={close} disabled={submitting}>
				<X size={20} strokeWidth={1.5} />
			</button>
		</header>
		<div class="body">{@render children()}</div>
		{#if error}<p class="error" role="alert">{error}</p>{/if}
		{#if variant !== 'form'}
			<footer>
				{#if variant !== 'info'}
					<Button variant="ghost" onclick={close} disabled={submitting}>{cancelLabel}</Button>
				{/if}
				<Button
					variant={variant === 'danger'
						? 'danger'
						: variant === 'confirm'
							? 'primary'
							: 'secondary'}
					loading={submitting}
					onclick={() => (variant === 'info' ? close() : onconfirm?.())}
				>
					{confirmLabel}
				</Button>
			</footer>
		{/if}
	</div>
</dialog>

<style>
	.dialog {
		width: min(100% - 2 * var(--space-4), 480px);
		max-height: min(100dvh - 2 * var(--space-6), 720px);
		padding: 0;
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-card);
		background: var(--surface);
		color: var(--text);
	}

	.sm {
		width: min(100% - 2 * var(--space-4), 400px);
	}

	.lg {
		width: min(100% - 2 * var(--space-4), 720px);
	}

	.dialog::backdrop {
		background: var(--scrim);
	}

	.inner {
		display: grid;
		gap: var(--space-4);
		padding: var(--space-5);
	}

	header {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: var(--space-3);
	}

	h2 {
		margin: 0;
		font-size: var(--text-small-heading);
		line-height: var(--leading-heading);
	}

	.close {
		display: grid;
		flex: none;
		place-items: center;
		width: var(--tap);
		height: var(--tap);
		margin: calc(-1 * var(--space-2)) calc(-1 * var(--space-2)) 0 0;
		border: 0;
		border-radius: var(--radius-button);
		background: transparent;
		color: var(--muted);
		cursor: pointer;
	}

	.close:hover {
		background: var(--hover);
		color: var(--text);
	}

	.body {
		font-size: var(--text-body);
		line-height: var(--leading-body);
	}

	.body :global(p) {
		margin: 0 0 var(--space-3);
	}

	.error {
		margin: 0;
		padding: var(--space-3);
		border-radius: var(--radius-input);
		background: var(--selected);
		color: var(--danger-text);
		font-size: var(--text-secondary);
	}

	footer {
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		gap: var(--space-2);
	}

	/* Bottom sheet on phones */
	@media (width < 768px) {
		.dialog,
		.dialog.sm,
		.dialog.lg {
			width: 100%;
			max-width: 100%;
			max-height: 90dvh;
			margin: auto 0 0;
			border-radius: var(--radius-card) var(--radius-card) 0 0;
		}

		.inner {
			padding-bottom: calc(var(--space-5) + env(safe-area-inset-bottom));
		}

		footer {
			flex-direction: column-reverse;
		}

		footer :global(.btn) {
			width: 100%;
		}
	}
</style>
