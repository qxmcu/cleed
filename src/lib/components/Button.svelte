<!--
  Button: primary (solid terracotta, one per screen), secondary (tonal), ghost (text),
  danger (clay text on a tonal fill). States: hover, pressed, focus-visible, disabled,
  loading (spinner, label kept). Renders a link when href is set.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLButtonAttributes } from 'svelte/elements';
	import Spinner from './Spinner.svelte';
	import { network } from './network.svelte.ts';

	type Props = HTMLButtonAttributes & {
		variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
		size?: 'md' | 'sm';
		loading?: boolean;
		href?: string;
		full?: boolean;
		/** Disabled while offline (spec: Offline). */
		needsNetwork?: boolean;
		children: Snippet;
		icon?: Snippet;
	};
	let {
		variant = 'secondary',
		size = 'md',
		loading = false,
		disabled = false,
		href,
		full = false,
		needsNetwork = false,
		type = 'button',
		children,
		icon,
		...rest
	}: Props = $props();
</script>

{#if href && !disabled}
	<a {href} class="btn {variant} {size}" class:full>
		{#if icon}{@render icon()}{/if}
		<span>{@render children()}</span>
	</a>
{:else}
	<button
		{type}
		class="btn {variant} {size}"
		class:full
		class:loading
		disabled={disabled || loading || (needsNetwork && !network.online)}
		title={needsNetwork && !network.online ? 'You’re offline' : undefined}
		aria-busy={loading || undefined}
		{...rest}
	>
		{#if loading}<Spinner />{:else if icon}{@render icon()}{/if}
		<span>{@render children()}</span>
	</button>
{/if}

<style>
	.btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: var(--space-2);
		min-height: var(--tap);
		padding: 0 var(--space-4);
		border: 0;
		border-radius: var(--radius-button);
		font-size: var(--text-secondary);
		font-weight: 500;
		line-height: 1;
		text-decoration: none;
		cursor: pointer;
		transition: background-color var(--motion-fast) var(--ease);
		user-select: none;
		white-space: nowrap;
	}

	.sm {
		min-height: 36px;
		padding: 0 var(--space-3);
		font-size: var(--text-caption);
	}

	.full {
		width: 100%;
	}

	.primary {
		background: var(--terracotta);
		color: var(--on-terracotta);
		font-weight: 600;
	}

	.primary:hover:not(:disabled) {
		background: var(--terracotta-pressed);
	}

	.primary:active:not(:disabled) {
		background: var(--terracotta-pressed);
	}

	.secondary {
		background: var(--fill);
		color: var(--paper);
	}

	.ghost {
		background: transparent;
		color: var(--paper);
	}

	.danger {
		background: var(--fill);
		color: var(--clay-text);
	}

	.secondary:hover:not(:disabled),
	.ghost:hover:not(:disabled),
	.danger:hover:not(:disabled) {
		background: var(--hover);
	}

	.secondary:active:not(:disabled),
	.ghost:active:not(:disabled),
	.danger:active:not(:disabled) {
		background: var(--pressed);
	}

	.btn:disabled {
		cursor: not-allowed;
		opacity: 0.5;
	}

	.btn.loading:disabled {
		cursor: progress;
		opacity: 0.8;
	}
</style>
