<!--
  Button: primary (solid light fill, one per screen), secondary (hairline border), ghost (text),
  danger (terracotta text, hairline border). States: hover, pressed, focus-visible, disabled,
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
		min-height: 40px;
		padding: 0 var(--space-4);
		border: 1px solid transparent;
		border-radius: var(--radius-button);
		font-size: var(--text-secondary);
		font-weight: 500;
		line-height: 1;
		text-decoration: none;
		cursor: pointer;
		transition:
			background-color var(--motion-fast) var(--ease),
			border-color var(--motion-fast) var(--ease);
		user-select: none;
		white-space: nowrap;
	}

	.btn:hover {
		text-decoration: none;
	}

	.sm {
		min-height: var(--control-sm);
		padding: 0 var(--space-3);
		font-size: var(--text-caption);
	}

	/* Keeps a 44 px tap area around smaller buttons on touch screens. */
	@media (pointer: coarse) {
		.btn {
			min-height: var(--tap);
		}

		.sm {
			min-height: 36px;
		}
	}

	.full {
		width: 100%;
	}

	.primary {
		background: var(--primary);
		color: var(--on-primary);
		font-weight: 550;
	}

	.primary:hover:not(:disabled),
	.primary:active:not(:disabled) {
		background: var(--primary-hover);
	}

	.secondary {
		border-color: var(--rule-strong);
		background: transparent;
		color: var(--text);
	}

	.ghost {
		background: transparent;
		color: var(--muted);
	}

	.ghost:hover:not(:disabled) {
		color: var(--text);
	}

	.danger {
		border-color: var(--rule-strong);
		background: transparent;
		color: var(--danger-text);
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

	@media (prefers-reduced-motion: reduce) {
		.btn {
			transition: none;
		}
	}
</style>
