<!--
  Flair chip: display mode (a quiet text label) or toggle mode (a button with aria-pressed).
  States: default, selected (raised fill + check), disabled. No colour coding.
-->
<script lang="ts">
	import { Check } from '@lucide/svelte';
	import { FLAIRS, type Flair } from '#lib/shared/catalog.ts';

	type Props = {
		flair: Flair;
		selectable?: boolean;
		selected?: boolean;
		disabled?: boolean;
		onclick?: () => void;
	};
	let { flair, selectable = false, selected = false, disabled = false, onclick }: Props = $props();
	const label = $derived(FLAIRS.find((f) => f.id === flair)?.label ?? flair);
</script>

{#if selectable}
	<button type="button" class="chip" class:selected aria-pressed={selected} {disabled} {onclick}>
		{#if selected}<Check size={14} strokeWidth={2} aria-hidden="true" />{/if}
		{label}
	</button>
{:else}
	<span class="chip static">{label}</span>
{/if}

<style>
	.chip {
		position: relative;
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		min-height: var(--control-sm);
		padding: 0 var(--space-3);
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-sm);
		background: transparent;
		color: var(--muted);
		font: inherit;
		font-size: var(--text-secondary);
		font-weight: 450;
		white-space: nowrap;
		cursor: pointer;
		transition: background-color var(--motion-fast) var(--ease);
	}

	.chip.static {
		min-height: 20px;
		padding: 0 6px;
		border-color: var(--rule);
		font-size: var(--text-caption);
		cursor: default;
	}

	button.chip::before {
		/* 44 px tap area */
		content: '';
		position: absolute;
		inset: -7px 0;
	}

	button.chip:hover:not(:disabled) {
		background: var(--hover);
		color: var(--text);
	}

	button.chip:active:not(:disabled) {
		background: var(--pressed);
	}

	.chip.selected {
		border-color: var(--text);
		background: var(--raised);
		color: var(--text);
		font-weight: 550;
	}

	.chip:disabled {
		opacity: 0.5;
		cursor: not-allowed;
	}

	@media (prefers-reduced-motion: reduce) {
		.chip {
			transition: none;
		}
	}
</style>
